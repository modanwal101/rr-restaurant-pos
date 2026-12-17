import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Restaurant } from '../models/Restaurant.model';
import { User } from '../models/User.model';
import { AuthPayload } from '../types/express';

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