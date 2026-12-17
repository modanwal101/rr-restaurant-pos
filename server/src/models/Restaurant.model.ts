import mongoose, { Document, Schema } from 'mongoose';

export interface IRestaurant extends Document {
  name: string;
  slug: string;
  phone?: string;
  address?: string;
  upiId?: string;
  gstNumber?: string;
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  gstPercentage: number;
  orderApprovalMode: 'MANUAL' | 'PIN';
  googleReviewUrl?: string;
  planTier: 'STARTER' | 'GROWTH' | 'PRO';
  subscriptionStatus: 'TRIAL' | 'ACTIVE' | 'GRACE' | 'EXPIRED';
  expiryDate: Date;
  waWalletBalance: number;
}

const restaurantSchema = new Schema<IRestaurant>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    address: { type: String, trim: true },
    upiId: { type: String, trim: true },
    gstNumber: { type: String, trim: true },
    taxType: { type: String, enum: ['INCLUSIVE', 'EXCLUSIVE'], default: 'EXCLUSIVE' },
    gstPercentage: { type: Number, default: 5 },
    orderApprovalMode: { type: String, enum: ['MANUAL', 'PIN'], default: 'MANUAL' },
    googleReviewUrl: { type: String, trim: true },
    planTier: { type: String, enum: ['STARTER', 'GROWTH', 'PRO'], default: 'PRO' },
    subscriptionStatus: {
      type: String,
      enum: ['TRIAL', 'ACTIVE', 'GRACE', 'EXPIRED'],
      default: 'TRIAL',
    },
    expiryDate: {
      type: Date,
      default: () => new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14-day Pro Trial
    },
    waWalletBalance: { type: Number, default: 25 },
  },
  { timestamps: true }
);

export const Restaurant = mongoose.model<IRestaurant>('Restaurant', restaurantSchema);