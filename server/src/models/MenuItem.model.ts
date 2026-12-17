import mongoose, { Document, Schema } from 'mongoose';

export interface IMenuVariant {
  label: string; // e.g., "Quarter", "Half", "Full"
  price: number;
}

export interface IMenuAddon {
  name: string; // e.g., "Extra Butter", "Extra Cheese"
  price: number;
}

export interface IMenuItem extends Document {
  restaurantId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  price: number; // Single price OR lowest variant price
  variants: IMenuVariant[];
  addons: IMenuAddon[];
  category: string;
  imageUrl?: string;
  dietaryTag: 'VEG' | 'NON_VEG' | 'JAIN';
  isAvailable: boolean;
  isBestseller: boolean;
  timeSlot: 'ALL' | 'BREAKFAST' | 'LUNCH' | 'DINNER';
}

const menuVariantSchema = new Schema<IMenuVariant>(
  {
    label: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const menuAddonSchema = new Schema<IMenuAddon>(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const menuItemSchema = new Schema<IMenuItem>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    price: { type: Number, required: true, min: 0 },
    variants: { type: [menuVariantSchema], default: [] },
    addons: { type: [menuAddonSchema], default: [] },
    category: { type: String, required: true, trim: true },
    imageUrl: { type: String, trim: true },
    dietaryTag: { type: String, enum: ['VEG', 'NON_VEG', 'JAIN'], default: 'VEG' },
    isAvailable: { type: Boolean, default: true },
    isBestseller: { type: Boolean, default: false },
    timeSlot: {
      type: String,
      enum: ['ALL', 'BREAKFAST', 'LUNCH', 'DINNER'],
      default: 'ALL',
    },
  },
  { timestamps: true }
);

menuItemSchema.index({ restaurantId: 1, category: 1 });

export const MenuItem = mongoose.model<IMenuItem>('MenuItem', menuItemSchema);