import { Request, Response } from 'express';
import { Restaurant } from '../models/Restaurant.model';
import { Table } from '../models/Table.model';
import { TableSession } from '../models/TableSession.model';
import { KOT } from '../models/KOT.model';
import { Bill, IBillItem } from '../models/Bill.model';
import { AuditLog } from '../models/AuditLog.model';
import { Customer } from '../models/Customer.model';
import { getIO } from '../sockets/socket';

const buildPaymentAndShareLinks = (
  restaurantName: string,
  upiId: string | undefined,
  billNumber: string,
  grandTotal: number,
  itemsCount: number,
  customerPhone?: string
) => {
  const upiLink = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(restaurantName)}&am=${grandTotal.toFixed(
        2
      )}&cu=INR&tn=${encodeURIComponent(billNumber)}`
    : null;

  const message =
    `*${restaurantName}*\n` +
    `Bill No: ${billNumber}\n` +
    `Items: ${itemsCount}\n` +
    `Total Amount: ₹${grandTotal}\n` +
    `Thank you for dining with us!`;

  let whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
  if (customerPhone) {
    const digits = customerPhone.replace(/\D/g, '');
    const formattedPhone = digits.length === 10 ? `91${digits}` : digits;
    whatsappShareUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
  }

  return { upiLink, whatsappShareUrl };
};

// POST /api/bills/generate
export const generateBill = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const { sessionId, discount = 0, customerPhone, customerName } = req.body;

  if (!sessionId) {
    res.status(400).json({ message: 'sessionId is required' });
    return;
  }

  const restaurant = await Restaurant.findById(restaurantId);
  if (!restaurant) {
    res.status(404).json({ message: 'Restaurant not found' });
    return;
  }

  const session = await TableSession.findOne({ _id: sessionId, restaurantId });
  if (!session || session.status === 'CLOSED') {
    res.status(400).json({ message: 'Active session not found or already closed' });
    return;
  }

  // Merge all non-rejected KOT items for this session
  const kots = await KOT.find({
    sessionId: session._id,
    restaurantId,
    status: { $ne: 'REJECTED' },
  });

  if (kots.length === 0) {
    res.status(400).json({ message: 'No valid orders found to generate bill' });
    return;
  }

  const mergedMap = new Map<string, IBillItem>();
  for (const kot of kots) {
    for (const item of kot.items) {
      const key = `${item.name}_${item.price}`;
      const existing = mergedMap.get(key);
      if (existing) {
        existing.quantity += item.quantity;
        existing.total = existing.quantity * existing.price;
      } else {
        mergedMap.set(key, {
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          total: item.price * item.quantity,
        });
      }
    }
  }

  const mergedItems = Array.from(mergedMap.values());
  const subTotal = mergedItems.reduce((sum, item) => sum + item.total, 0);
  const safeDiscount = Math.min(Math.max(0, Number(discount) || 0), subTotal);
  const taxableAmount = subTotal - safeDiscount;

  let gstAmount = 0;
  let exactTotal = taxableAmount;

  if (restaurant.gstPercentage > 0) {
    if (restaurant.taxType === 'EXCLUSIVE') {
      gstAmount = Number(((taxableAmount * restaurant.gstPercentage) / 100).toFixed(2));
      exactTotal = taxableAmount + gstAmount;
    } else {
      gstAmount = Number(
        (taxableAmount - taxableAmount / (1 + restaurant.gstPercentage / 100)).toFixed(2)
      );
      exactTotal = taxableAmount;
    }
  }

  const grandTotal = Math.round(exactTotal);
  const roundOff = Number((grandTotal - exactTotal).toFixed(2));

  // Check if an UNPAID bill already exists for this session (update it), else create new
  let bill = await Bill.findOne({ sessionId: session._id, restaurantId, paymentStatus: 'UNPAID' });

  if (!bill) {
    const billCount = await Bill.countDocuments({ restaurantId });
    const billNumber = `INV-${1001 + billCount}`;

    bill = await Bill.create({
      restaurantId,
      sessionId: session._id,
      billNumber,
      tableNumber: session.tableNumber,
      sessionType: session.sessionType,
      items: mergedItems,
      subTotal,
      discount: safeDiscount,
      taxType: restaurant.taxType,
      gstPercentage: restaurant.gstPercentage,
      gstAmount,
      roundOff,
      grandTotal,
      customerPhone,
      customerName,
    });
  } else {
    bill.items = mergedItems;
    bill.subTotal = subTotal;
    bill.discount = safeDiscount;
    bill.gstAmount = gstAmount;
    bill.roundOff = roundOff;
    bill.grandTotal = grandTotal;
    if (customerPhone) bill.customerPhone = customerPhone;
    if (customerName) bill.customerName = customerName;
    await bill.save();
  }

  // Audit high discounts (> 15% of subTotal)
  if (safeDiscount > subTotal * 0.15 && req.user?.userId) {
    await AuditLog.create({
      restaurantId,
      staffId: req.user.userId,
      action: 'HIGH_DISCOUNT',
      targetId: bill.billNumber,
      details: `Applied ₹${safeDiscount} discount on ₹${subTotal} bill (${bill.billNumber})`,
    });
  }

  // Lock session & table into BILLING mode
  session.status = 'BILLING';
  if (customerPhone) session.customerPhone = customerPhone;
  await session.save();

  if (session.tableId) {
    await Table.findByIdAndUpdate(session.tableId, { status: 'BILLING' });
  }

  const links = buildPaymentAndShareLinks(
    restaurant.name,
    restaurant.upiId,
    bill.billNumber,
    bill.grandTotal,
    mergedItems.length,
    bill.customerPhone
  );

  getIO().to(`session_${session._id}`).emit('bill_generated', { bill, ...links });
  getIO().to(`restaurant_${restaurantId}`).emit('table_updated', {
    tableNumber: session.tableNumber,
    status: 'BILLING',
  });

  res.status(201).json({ bill, ...links });
};

// POST /api/bills/:id/settle
export const settleBill = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const { paymentMode = 'CASH', splitDetails, customerPhone, customerName } = req.body;

  const bill = await Bill.findOne({ _id: String(req.params.id), restaurantId });
  if (!bill) {
    res.status(404).json({ message: 'Bill not found' });
    return;
  }

  if (bill.paymentStatus === 'PAID') {
    res.status(400).json({ message: 'Bill is already settled' });
    return;
  }

  bill.paymentMode = paymentMode;
  bill.paymentStatus = 'PAID';
  if (paymentMode === 'SPLIT' && splitDetails) {
    bill.splitDetails = {
      cash: Number(splitDetails.cash) || 0,
      upi: Number(splitDetails.upi) || 0,
    };
  }
  if (customerPhone) bill.customerPhone = customerPhone;
  if (customerName) bill.customerName = customerName;
  await bill.save();

  // Close session & free the table with a fresh PIN
  const session = await TableSession.findByIdAndUpdate(
    bill.sessionId,
    { status: 'CLOSED' },
    { new: true }
  );

  if (session?.tableId) {
    await Table.findByIdAndUpdate(session.tableId, {
      status: 'AVAILABLE',
      currentSessionId: null,
      activePin: String(Math.floor(1000 + Math.random() * 9000)),
    });
  }

  // Upsert Customer CRM record if mobile number was captured
  if (bill.customerPhone) {
    await Customer.findOneAndUpdate(
      { restaurantId, phone: bill.customerPhone },
      {
        $inc: { visitCount: 1, totalSpent: bill.grandTotal },
        $set: {
          lastVisit: new Date(),
          ...(bill.customerName ? { name: bill.customerName } : {}),
        },
      },
      { upsert: true, new: true }
    );
  }

  const restaurant = await Restaurant.findById(restaurantId).select(
    'name upiId googleReviewUrl'
  );
  const links = buildPaymentAndShareLinks(
    restaurant?.name || 'Restaurant',
    restaurant?.upiId,
    bill.billNumber,
    bill.grandTotal,
    bill.items.length,
    bill.customerPhone
  );

  getIO().to(`session_${bill.sessionId}`).emit('bill_settled', {
    bill,
    googleReviewUrl: restaurant?.googleReviewUrl || null,
  });
  getIO().to(`restaurant_${restaurantId}`).emit('table_updated', {
    tableNumber: bill.tableNumber,
    status: 'AVAILABLE',
  });

  res.json({
    message: 'Payment settled and table released',
    bill,
    ...links,
    googleReviewUrl: restaurant?.googleReviewUrl || null,
  });
};

// PATCH /api/bills/:id/void
export const voidBill = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const { reason } = req.body;

  if (!reason) {
    res.status(400).json({ message: 'Reason is required to void a bill' });
    return;
  }

  const bill = await Bill.findOneAndUpdate(
    { _id: String(req.params.id), restaurantId },
    { paymentStatus: 'VOID', voidReason: reason },
    { new: true }
  );

  if (!bill) {
    res.status(404).json({ message: 'Bill not found' });
    return;
  }

  if (req.user?.userId) {
    await AuditLog.create({
      restaurantId,
      staffId: req.user.userId,
      action: 'BILL_VOID',
      targetId: bill.billNumber,
      details: `Voided bill ${bill.billNumber} (₹${bill.grandTotal}). Reason: ${reason}`,
    });
  }

  res.json({ message: 'Bill marked as VOID', bill });
};

// GET /api/bills (Recent bills + Day-End Collection Summary)
export const getBillsAndSummary = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const bills = await Bill.find({ restaurantId }).sort({ createdAt: -1 }).limit(100);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const todaysPaidBills = bills.filter(
    (b) => b.paymentStatus === 'PAID' && new Date((b as unknown as { createdAt: Date }).createdAt) >= startOfToday
  );

  const summary = todaysPaidBills.reduce(
    (acc, b) => {
      acc.totalSales += b.grandTotal;
      acc.totalOrders += 1;
      if (b.paymentMode === 'CASH') acc.cash += b.grandTotal;
      else if (b.paymentMode === 'UPI') acc.upi += b.grandTotal;
      else if (b.paymentMode === 'CARD') acc.card += b.grandTotal;
      else if (b.paymentMode === 'SPLIT' && b.splitDetails) {
        acc.cash += b.splitDetails.cash || 0;
        acc.upi += b.splitDetails.upi || 0;
      }
      return acc;
    },
    { totalSales: 0, totalOrders: 0, cash: 0, upi: 0, card: 0 }
  );

  res.json({ summary, bills });
};

// GET /api/public/:slug/session/:sessionId/bill (Customer phone receipt view)
export const getPublicSessionBill = async (req: Request, res: Response): Promise<void> => {
  const { slug, sessionId } = req.params;
  const restaurant = await Restaurant.findOne({ slug: String(slug).toLowerCase() }).select(
    'name upiId googleReviewUrl'
  );
  if (!restaurant) {
    res.status(404).json({ message: 'Restaurant not found' });
    return;
  }

  const bill = await Bill.findOne({
    restaurantId: restaurant._id,
    sessionId: String(sessionId),
    paymentStatus: { $ne: 'VOID' },
  });

  if (!bill) {
    res.status(404).json({ message: 'Bill not generated yet' });
    return;
  }

  const links = buildPaymentAndShareLinks(
    restaurant.name,
    restaurant.upiId,
    bill.billNumber,
    bill.grandTotal,
    bill.items.length,
    bill.customerPhone
  );

  res.json({
    bill,
    ...links,
    googleReviewUrl: restaurant.googleReviewUrl || null,
  });
};