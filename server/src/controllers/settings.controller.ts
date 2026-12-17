import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { Restaurant } from '../models/Restaurant.model';
import { User } from '../models/User.model';
import { AuditLog } from '../models/AuditLog.model';
import { Customer } from '../models/Customer.model';

// GET /api/settings
export const getSettings = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const restaurant = await Restaurant.findById(restaurantId).select(
      'name slug phone upiId orderApprovalMode taxType gstPercentage googleReviewUrl planTier subscriptionStatus'
    );

    if (!restaurant) {
      res.status(404).json({ message: 'Restaurant not found' });
      return;
    }

    res.json(restaurant);
  } catch (error) {
    console.error('Get Settings Error:', error);
    res.status(500).json({ message: 'Settings load nahi ho payi.' });
  }
};

// PUT /api/settings (Owner only)
export const updateSettings = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const restaurant = await Restaurant.findById(restaurantId);

    if (!restaurant) {
      res.status(404).json({ message: 'Restaurant not found' });
      return;
    }

    const {
      name,
      phone,
      upiId,
      orderApprovalMode,
      taxType,
      gstPercentage,
      googleReviewUrl,
    } = req.body;

    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (!trimmedName) {
        res.status(400).json({ message: 'Restaurant name khali nahi ho sakta' });
        return;
      }
      restaurant.name = trimmedName;
    }

    if (phone !== undefined) {
      restaurant.phone = String(phone).trim() || undefined;
    }

    if (upiId !== undefined) {
      restaurant.upiId = String(upiId).trim() || undefined;
    }

    if (googleReviewUrl !== undefined) {
      restaurant.googleReviewUrl = String(googleReviewUrl).trim() || undefined;
    }

    if (orderApprovalMode !== undefined) {
      if (!['MANUAL', 'PIN'].includes(orderApprovalMode)) {
        res.status(400).json({ message: 'Order mode sirf MANUAL ya PIN ho sakta hai' });
        return;
      }
      restaurant.orderApprovalMode = orderApprovalMode;
    }

    if (taxType !== undefined) {
      if (!['INCLUSIVE', 'EXCLUSIVE'].includes(taxType)) {
        res.status(400).json({ message: 'Tax type sirf INCLUSIVE ya EXCLUSIVE ho sakta hai' });
        return;
      }
      restaurant.taxType = taxType;
    }

    if (gstPercentage !== undefined) {
      const parsedGst = Number(gstPercentage);
      if (!Number.isFinite(parsedGst) || parsedGst < 0 || parsedGst > 28) {
        res.status(400).json({ message: 'GST percentage 0 se 28 ke beech hona chahiye' });
        return;
      }
      restaurant.gstPercentage = parsedGst;
    }

    await restaurant.save();

    res.json({
      message: 'Settings save ho gayi!',
      restaurant: {
        id: restaurant._id,
        name: restaurant.name,
        slug: restaurant.slug,
        phone: restaurant.phone,
        upiId: restaurant.upiId,
        orderApprovalMode: restaurant.orderApprovalMode,
        taxType: restaurant.taxType,
        gstPercentage: restaurant.gstPercentage,
        googleReviewUrl: restaurant.googleReviewUrl,
        planTier: restaurant.planTier,
        subscriptionStatus: restaurant.subscriptionStatus,
      },
    });
  } catch (error) {
    console.error('Update Settings Error:', error);
    res.status(500).json({ message: 'Settings save nahi ho payi.' });
  }
};

// GET /api/settings/staff (Owner only)
export const getStaffMembers = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const staff = await User.find({ restaurantId })
      .select('name email role createdAt')
      .sort({ createdAt: 1 });

    res.json(staff);
  } catch (error) {
    console.error('Get Staff Error:', error);
    res.status(500).json({ message: 'Staff list load nahi ho payi.' });
  }
};

// POST /api/settings/staff (Owner only)
export const createStaffMember = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const { name, email, password, role } = req.body;

    if (!name || !email || !password || !role) {
      res.status(400).json({ message: 'Name, email, password aur role required hain' });
      return;
    }

    if (!['cashier', 'kitchen'].includes(role)) {
      res.status(400).json({ message: 'Staff role sirf cashier ya kitchen ho sakta hai' });
      return;
    }

    if (String(password).length < 6) {
      res.status(400).json({ message: 'Password kam se kam 6 characters ka hona chahiye' });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      res.status(409).json({ message: 'Ye email pehle se registered hai' });
      return;
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const staff = await User.create({
      restaurantId,
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role,
    });

    res.status(201).json({
      _id: staff._id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
    });
  } catch (error) {
    console.error('Create Staff Error:', error);
    res.status(500).json({ message: 'Staff account create nahi ho paya.' });
  }
};

// DELETE /api/settings/staff/:id (Owner only)
export const deleteStaffMember = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const targetId = String(req.params.id);

    if (targetId === req.user?.userId) {
      res.status(400).json({ message: 'Aap apna account delete nahi kar sakte' });
      return;
    }

    const target = await User.findOne({ _id: targetId, restaurantId });
    if (!target) {
      res.status(404).json({ message: 'Staff member not found' });
      return;
    }

    if (target.role === 'owner') {
      res.status(400).json({ message: 'Owner account delete nahi kiya ja sakta' });
      return;
    }

    await User.findByIdAndDelete(target._id);
    res.json({ message: 'Staff account remove ho gaya' });
  } catch (error) {
    console.error('Delete Staff Error:', error);
    res.status(500).json({ message: 'Staff account delete nahi ho paya.' });
  }
};

// GET /api/settings/audit-logs (Owner only)
export const getAuditLogs = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const logs = await AuditLog.find({ restaurantId })
      .populate('staffId', 'name email role')
      .sort({ createdAt: -1 })
      .limit(100);

    res.json(logs);
  } catch (error) {
    console.error('Get Audit Logs Error:', error);
    res.status(500).json({ message: 'Audit logs load nahi ho paye.' });
  }
};

// GET /api/settings/customers (Owner & Cashier)
export const getCustomers = async (req: Request, res: Response): Promise<void> => {
  try {
    const restaurantId = req.user?.restaurantId;
    const customers = await Customer.find({ restaurantId })
      .sort({ lastVisit: -1 })
      .limit(200);

    res.json(customers);
  } catch (error) {
    console.error('Get Customers Error:', error);
    res.status(500).json({ message: 'Customer list load nahi ho payi.' });
  }
};