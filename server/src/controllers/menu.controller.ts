import { Request, Response } from 'express';
import { MenuItem, IMenuVariant, IMenuAddon } from '../models/MenuItem.model';

const normalizeVariants = (raw: unknown): IMenuVariant[] => {
  if (!Array.isArray(raw)) return [];
  const cleaned: IMenuVariant[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    const label = String((entry as { label?: unknown })?.label || '').trim();
    const rawPrice = (entry as { price?: unknown })?.price;
    if (rawPrice === '' || rawPrice === null || rawPrice === undefined) continue;

    const price = Number(rawPrice);
    if (!label || !Number.isFinite(price) || price < 0) continue;

    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    cleaned.push({ label, price });
  }

  return cleaned;
};

const normalizeAddons = (raw: unknown): IMenuAddon[] => {
  if (!Array.isArray(raw)) return [];
  const cleaned: IMenuAddon[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    const name = String((entry as { name?: unknown })?.name || '').trim();
    const rawPrice = (entry as { price?: unknown })?.price;
    if (rawPrice === '' || rawPrice === null || rawPrice === undefined) continue;

    const price = Number(rawPrice);
    if (!name || !Number.isFinite(price) || price < 0) continue;

    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    cleaned.push({ name, price });
  }

  return cleaned;
};

// GET /api/menu
export const getMenuItems = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(400).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const items = await MenuItem.find({ restaurantId }).sort({ category: 1, createdAt: -1 });
  res.json(items);
};

// POST /api/menu
export const createMenuItem = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const {
    name,
    description,
    price,
    variants: rawVariants,
    addons: rawAddons,
    category,
    imageUrl,
    dietaryTag,
    isBestseller,
    timeSlot,
  } = req.body;

  if (!name || !category) {
    res.status(400).json({ message: 'Name and category are required' });
    return;
  }

  const variants = normalizeVariants(rawVariants);
  const addons = normalizeAddons(rawAddons);
  let finalPrice: number;

  if (variants.length > 0) {
    finalPrice = Math.min(...variants.map((v) => v.price));
  } else {
    if (price === '' || price === undefined || price === null) {
      res.status(400).json({
        message: 'Price ya Portion variants (Quarter/Half/Full) required hain',
      });
      return;
    }
    finalPrice = Number(price);
    if (!Number.isFinite(finalPrice) || finalPrice < 0) {
      res.status(400).json({ message: 'Valid price enter karein' });
      return;
    }
  }

  const item = await MenuItem.create({
    restaurantId,
    name: String(name).trim(),
    description: description ? String(description).trim() : undefined,
    price: finalPrice,
    variants,
    addons,
    category: String(category).trim(),
    imageUrl: imageUrl ? String(imageUrl).trim() : undefined,
    dietaryTag,
    isBestseller: Boolean(isBestseller),
    timeSlot,
  });

  res.status(201).json(item);
};

// PUT /api/menu/:id
export const updateMenuItem = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const existing = await MenuItem.findOne({ _id: req.params.id, restaurantId });

  if (!existing) {
    res.status(404).json({ message: 'Menu item not found' });
    return;
  }

  const {
    name,
    description,
    price,
    variants: rawVariants,
    addons: rawAddons,
    category,
    imageUrl,
    dietaryTag,
    isBestseller,
    timeSlot,
  } = req.body;

  if (name !== undefined) existing.name = String(name).trim();
  if (category !== undefined) existing.category = String(category).trim();
  if (description !== undefined) {
    existing.description = String(description).trim() || undefined;
  }
  if (imageUrl !== undefined) {
    existing.imageUrl = String(imageUrl).trim() || undefined;
  }
  if (dietaryTag !== undefined) existing.dietaryTag = dietaryTag;
  if (timeSlot !== undefined) existing.timeSlot = timeSlot;
  if (isBestseller !== undefined) existing.isBestseller = Boolean(isBestseller);
  if (rawAddons !== undefined) existing.addons = normalizeAddons(rawAddons);

  if (rawVariants !== undefined) {
    const variants = normalizeVariants(rawVariants);
    existing.variants = variants;

    if (variants.length > 0) {
      existing.price = Math.min(...variants.map((v) => v.price));
    } else if (price !== undefined && price !== '' && price !== null) {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        res.status(400).json({ message: 'Valid price enter karein' });
        return;
      }
      existing.price = parsedPrice;
    } else {
      res.status(400).json({
        message: 'Price ya Portion variants (Quarter/Half/Full) required hain',
      });
      return;
    }
  } else if (price !== undefined && price !== '' && price !== null) {
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      res.status(400).json({ message: 'Valid price enter karein' });
      return;
    }
    existing.price = parsedPrice;
  }

  await existing.save();
  res.json(existing);
};

// PATCH /api/menu/:id/toggle (Instant In-Stock / Out-of-Stock)
export const toggleItemAvailability = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const item = await MenuItem.findOne({ _id: req.params.id, restaurantId });

  if (!item) {
    res.status(404).json({ message: 'Menu item not found' });
    return;
  }

  item.isAvailable = !item.isAvailable;
  await item.save();

  res.json(item);
};

// DELETE /api/menu/:id
export const deleteMenuItem = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const deleted = await MenuItem.findOneAndDelete({ _id: req.params.id, restaurantId });

  if (!deleted) {
    res.status(404).json({ message: 'Menu item not found' });
    return;
  }

  res.json({ message: 'Item deleted successfully' });
};