import { Request, Response } from 'express';
import { Restaurant } from '../models/Restaurant.model';
import { MenuItem } from '../models/MenuItem.model';
import { Table } from '../models/Table.model';
import { TableSession } from '../models/TableSession.model';
import { KOT } from '../models/KOT.model';
import { getIO } from '../sockets/socket';

// GET /api/public/:slug?table=1
export const getPublicMenuAndSession = async (req: Request, res: Response): Promise<void> => {
  const slug = String(req.params.slug || '');
  const tableNumber = String(req.query.table || '');

  const restaurant = await Restaurant.findOne({ slug: slug.toLowerCase() }).select(
    'name slug upiId orderApprovalMode taxType gstPercentage googleReviewUrl subscriptionStatus'
  );

  if (!restaurant) {
    res.status(404).json({ message: 'Restaurant not found' });
    return;
  }

  const menu = await MenuItem.find({
    restaurantId: restaurant._id,
    isAvailable: true,
  }).sort({ category: 1, isBestseller: -1 });

  let table = null;
  let activeSession = null;
  let sessionKots: unknown[] = [];

  if (tableNumber) {
    table = await Table.findOne({ restaurantId: restaurant._id, tableNumber }).select(
      'tableNumber status currentSessionId'
    );

    if (table?.currentSessionId) {
      activeSession = await TableSession.findOne({
        _id: table.currentSessionId,
        status: { $in: ['OPEN', 'BILLING'] },
      });

      if (activeSession) {
        sessionKots = await KOT.find({
          sessionId: activeSession._id,
          status: { $ne: 'REJECTED' },
        }).sort({ createdAt: 1 });
      }
    }
  }

  res.json({ restaurant, menu, table, activeSession, sessionKots });
};

// POST /api/public/:slug/order
export const placeCustomerOrder = async (req: Request, res: Response): Promise<void> => {
  const slug = String(req.params.slug || '');
  const { tableNumber, items, pin } = req.body;

  if (!tableNumber || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ message: 'Table number and cart items are required' });
    return;
  }

  const restaurant = await Restaurant.findOne({ slug: slug.toLowerCase() });
  if (!restaurant) {
    res.status(404).json({ message: 'Restaurant not found' });
    return;
  }

  const table = await Table.findOne({
    restaurantId: restaurant._id,
    tableNumber: String(tableNumber),
  });
  if (!table) {
    res.status(404).json({ message: 'Invalid table number' });
    return;
  }

  if (table.status === 'BILLING') {
    res.status(400).json({ message: 'Bill is already being generated for this table' });
    return;
  }

  if (restaurant.orderApprovalMode === 'PIN' && table.activePin !== String(pin)) {
    res.status(403).json({ message: 'Invalid Table PIN. Please ask staff for the 4-digit PIN.' });
    return;
  }

  // Verify items, portions, add-ons & prices directly from DB
  const verifiedItems = [];
  for (const item of items) {
    const dbItem = await MenuItem.findOne({
      _id: item.menuItemId,
      restaurantId: restaurant._id,
      isAvailable: true,
    });
    if (!dbItem) {
      res.status(400).json({ message: `Item unavailable: ${item.name || item.menuItemId}` });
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
          message: `Please select portion (e.g. Quarter/Half/Full) for ${dbItem.name}`,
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
            message: `Add-on unavailable for ${dbItem.name}: ${reqName}`,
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
      restaurantId: restaurant._id,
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
  const initialKotStatus = restaurant.orderApprovalMode === 'PIN' ? 'APPROVED' : 'PENDING';

  const kot = await KOT.create({
    restaurantId: restaurant._id,
    sessionId: session._id,
    tableNumber: table.tableNumber,
    kotNumber: existingKotCount + 1,
    items: verifiedItems,
    source: 'QR',
    status: initialKotStatus,
  });

  getIO().to(`restaurant_${restaurant._id}`).emit('new_order', {
    kot,
    tableNumber: table.tableNumber,
    requiresApproval: initialKotStatus === 'PENDING',
  });

  res.status(201).json({
    message:
      initialKotStatus === 'PENDING'
        ? 'Order sent to counter for confirmation'
        : 'Order sent directly to kitchen',
    session,
    kot,
  });
};

// POST /api/public/:slug/call-waiter
export const callWaiter = async (req: Request, res: Response): Promise<void> => {
  const slug = String(req.params.slug || '');
  const { tableNumber, reason } = req.body;

  const restaurant = await Restaurant.findOne({ slug: slug.toLowerCase() });
  if (!restaurant) {
    res.status(404).json({ message: 'Restaurant not found' });
    return;
  }

  getIO().to(`restaurant_${restaurant._id}`).emit('waiter_called', {
    tableNumber: String(tableNumber),
    reason: reason || 'General Assistance',
    calledAt: new Date().toISOString(),
  });

  res.json({ message: 'Waiter has been notified' });
};