import mongoose, { Document, Schema } from 'mongoose';

export interface ICustomer extends Document {
  restaurantId: mongoose.Types.ObjectId;
  phone: string;
  name?: string;
  visitCount: number;
  totalSpent: number;
  lastVisit: Date;
  rating?: number;
}

const customerSchema = new Schema<ICustomer>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    phone: { type: String, required: true, trim: true },
    name: { type: String, trim: true },
    visitCount: { type: Number, default: 1 },
    totalSpent: { type: Number, default: 0 },
    lastVisit: { type: Date, default: Date.now },
    rating: { type: Number, min: 1, max: 5 },
  },
  { timestamps: true }
);

customerSchema.index({ restaurantId: 1, phone: 1 }, { unique: true });

export const Customer = mongoose.model<ICustomer>('Customer', customerSchema);