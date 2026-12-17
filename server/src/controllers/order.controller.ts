import { Request, Response } from 'express';
import { KOT } from '../models/KOT.model';
import { TableSession } from '../models/TableSession.model';
import { Table } from '../models/Table.model';
import { MenuItem } from '../models/MenuItem.model';
import { getIO } from '../sockets/socket';

// GET /api/orders/kots
export const getActiveKOTs = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const kots = await KOT.find({
    restaurantId,
    status: { $in: ['PENDING', 'APPROVED', 'PREPARING'] },
  }).sort({ createdAt: 1 });

  res.json(kots);
};

// PATCH /api/orders/kots/:id/status
export const updateKOTStatus = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const { status } = req.body;

  const validStatuses = ['APPROVED', 'PREPARING', 'SERVED', 'REJECTED'];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ message: 'Invalid KOT status' });
    return;
  }

  const kot = await KOT.findOneAndUpdate(
    { _id: req.params.id, restaurantId },
    { status },
    { new: true }
  );

  if (!kot) {
    res.status(404).json({ message: 'KOT not found' });
    return;
  }

  getIO().to(`restaurant_${restaurantId}`).emit('kot_updated', kot);
  getIO().to(`session_${kot.sessionId}`).emit('kot_updated', kot);

  res.json(kot);
};

// POST /api/orders/staff-order
export const createStaffOrder = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const { tableNumber, items } = req.body;

  if (!tableNumber || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ message: 'Table number and items are required' });
    return;
  }

  const table = await Table.findOne({ restaurantId, tableNumber: String(tableNumber) });
  if (!table) {
    res.status(404).json({ message: 'Table not found' });
    return;
  }

  const verifiedItems = [];
  for (const item of items) {
    const dbItem = await MenuItem.findOne({ _id: item.menuItemId, restaurantId });
    if (!dbItem) {
      res.status(400).json({ message: `Item not found: ${item.menuItemId}` });
      return;
    }

    let finalName = dbItem.name;
    let finalPrice = dbItem.price;

    if (dbItem.variants && dbItem.variants.length > 0) {
      const requestedLabel = String(item.variantLabel || '').trim();
      const matched = dbItem.variants.find(
        (v) => v.label.toLowerCase() === requestedLabel.toLowerCase()
      );
      if (!matched) {
        res.status(400).json({
          message: `Please select portion for ${dbItem.name}`,
        });
        return;
      }
      finalName = `${dbItem.name} (${matched.label})`;
      finalPrice = matched.price;
    }

    if (Array.isArray(item.addonNames) && item.addonNames.length > 0) {
      const dbAddons = dbItem.addons || [];
      const seenAddon = new Set<string>();
      const matchedAddons: { name: string; price: number }[] = [];

      for (const rawAddon of item.addonNames) {
        const reqName = String(rawAddon || '').trim();
        if (!reqName) continue;
        const key = reqName.toLowerCase();
        if (seenAddon.has(key)) continue;

        const found = dbAddons.find((a) => a.name.toLowerCase() === key);
        if (!found) {
          res.status(400).json({
            message: `Invalid add-on for ${dbItem.name}: ${reqName}`,
          });
          return;
        }
        seenAddon.add(key);
        matchedAddons.push({ name: found.name, price: found.price });
      }

      if (matchedAddons.length > 0) {
        matchedAddons.sort((a, b) => a.name.localeCompare(b.name));
        finalPrice += matchedAddons.reduce((sum, a) => sum + a.price, 0);
        finalName = `${finalName} + ${matchedAddons.map((a) => a.name).join(', ')}`;
      }
    }

    verifiedItems.push({
      menuItemId: dbItem._id,
      name: finalName,
      price: finalPrice,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      note: String(item.note || '').trim(),
    });
  }

  let session = table.currentSessionId
    ? await TableSession.findOne({ _id: table.currentSessionId, status: 'OPEN' })
    : null;

  if (!session) {
    session = await TableSession.create({
      restaurantId,
      tableId: table._id,
      tableNumber: table.tableNumber,
      sessionType: 'DINE_IN',
      status: 'OPEN',
    });
    table.status = 'OCCUPIED';
    table.currentSessionId = session._id;
    await table.save();
  }

  const existingKotCount = await KOT.countDocuments({ sessionId: session._id });

  const kot = await KOT.create({
    restaurantId,
    sessionId: session._id,
    tableNumber: table.tableNumber,
    kotNumber: existingKotCount + 1,
    items: verifiedItems,
    source: 'STAFF',
    status: 'APPROVED',
  });

  getIO().to(`restaurant_${restaurantId}`).emit('new_order', {
    kot,
    tableNumber: table.tableNumber,
    requiresApproval: false,
  });

  res.status(201).json({ session, kot });
};