import mongoose, { Document, Schema } from 'mongoose';

export interface IUser extends Document {
  restaurantId: mongoose.Types.ObjectId | null;
  name: string;
  email: string;
  passwordHash: string;
  role: 'super_admin' | 'owner' | 'cashier' | 'kitchen';
  isActive: boolean;
}

const userSchema = new Schema<IUser>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      default: null,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['super_admin', 'owner', 'cashier', 'kitchen'],
      default: 'owner',
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', userSchema);