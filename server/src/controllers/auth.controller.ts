import { Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Restaurant } from '../models/Restaurant.model';
import { User } from '../models/User.model';
import { AuthPayload } from '../types/express';
import { sendResetEmail } from '../utils/sendEmail';

const generateToken = (payload: AuthPayload): string => {
  return jwt.sign(payload, process.env.JWT_SECRET as string, { expiresIn: '7d' });
};

const createUniqueSlug = async (restaurantName: string): Promise<string> => {
  const baseSlug = restaurantName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');

  let slug = baseSlug || 'restaurant';
  let exists = await Restaurant.findOne({ slug });

  while (exists) {
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    slug = `${baseSlug}-${randomSuffix}`;
    exists = await Restaurant.findOne({ slug });
  }

  return slug;
};

// POST /api/auth/register
export const registerRestaurant = async (req: Request, res: Response): Promise<void> => {
  const { restaurantName, ownerName, email, password, phone, upiId } = req.body;

  if (!restaurantName || !ownerName || !email || !password) {
    res.status(400).json({ message: 'Restaurant name, owner name, email, and password are required' });
    return;
  }

  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    res.status(409).json({ message: 'Email is already registered' });
    return;
  }

  const slug = await createUniqueSlug(restaurantName);
  const restaurant = await Restaurant.create({
    name: restaurantName,
    slug,
    phone,
    upiId,
  });

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const owner = await User.create({
      restaurantId: restaurant._id,
      name: ownerName,
      email: email.toLowerCase(),
      passwordHash,
      role: 'owner',
    });

    const token = generateToken({
      userId: String(owner._id),
      restaurantId: String(restaurant._id),
      role: owner.role,
    });

    res.status(201).json({
      token,
      user: {
        id: owner._id,
        name: owner.name,
        email: owner.email,
        role: owner.role,
      },
      restaurant: {
        id: restaurant._id,
        name: restaurant.name,
        slug: restaurant.slug,
        planTier: restaurant.planTier,
        subscriptionStatus: restaurant.subscriptionStatus,
      },
    });
  } catch (error) {
    await Restaurant.findByIdAndDelete(restaurant._id);
    res.status(500).json({ message: 'Registration failed', error });
  }
};

// POST /api/auth/login
export const loginUser = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ message: 'Email and password are required' });
    return;
  }

  const user = await User.findOne({ email: email.toLowerCase(), isActive: true });
  if (!user) {
    res.status(401).json({ message: 'Invalid credentials' });
    return;
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    res.status(401).json({ message: 'Invalid credentials' });
    return;
  }

  const restaurant = user.restaurantId
    ? await Restaurant.findById(user.restaurantId).select('name slug planTier subscriptionStatus')
    : null;

  const token = generateToken({
    userId: String(user._id),
    restaurantId: user.restaurantId ? String(user.restaurantId) : null,
    role: user.role,
  });

  res.json({
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    restaurant,
  });
};

// POST /api/auth/forgot-password
export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
  const email =
    typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

  if (!email) {
    res.status(400).json({ message: 'Email is required' });
    return;
  }

  const genericResponse = {
    message: 'If an active account with that email exists, a password reset link has been sent.',
  };

  const user = await User.findOne({ email, isActive: true });
  if (!user) {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] No active account found for: ${email}`);
    }
    res.json(genericResponse);
    return;
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

  user.resetPasswordToken = hashedToken;
  user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
  await user.save();

  // CLIENT_URL mein agar comma se 2 URLs hon toh sirf pehle wala clean URL use karega
  const clientUrl =
    (process.env.CLIENT_URL || 'http://localhost:3000')
      .split(',')[0]
      ?.trim()
      .replace(/\/$/, '') || 'http://localhost:3000';

  const resetUrl = `${clientUrl}/reset-password/${rawToken}`;

  try {
    await sendResetEmail({ to: user.email, resetUrl });
  } catch (err) {
    console.error('Failed to send reset email:', err);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();
    res.status(500).json({ message: 'Could not send reset email. Please try again later.' });
    return;
  }

  res.json(genericResponse);
};

// POST /api/auth/reset-password/:token
export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : '';
  const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!rawToken) {
    res.status(400).json({ message: 'Reset token is missing' });
    return;
  }

  if (newPassword.length < 6) {
    res.status(400).json({ message: 'Password must be at least 6 characters' });
    return;
  }

  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

  const user = await User.findOne({
    resetPasswordToken: hashedToken,
    resetPasswordExpires: { $gt: new Date() },
    isActive: true,
  });

  if (!user) {
    res.status(400).json({ message: 'Invalid or expired reset link' });
    return;
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();

  res.json({ message: 'Password updated successfully. You can now sign in.' });
};