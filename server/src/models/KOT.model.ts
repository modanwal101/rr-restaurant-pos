import mongoose, { Document, Schema } from 'mongoose';

export interface IKOTItem {
  menuItemId: mongoose.Types.ObjectId;
  name: string;
  price: number;
  quantity: number;
  note?: string;
}

export interface IKOT extends Document {
  restaurantId: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId;
  tableNumber: string;
  kotNumber: number;
  items: IKOTItem[];
  source: 'QR' | 'STAFF';
  status: 'PENDING' | 'APPROVED' | 'PREPARING' | 'SERVED' | 'REJECTED';
}

const kotSchema = new Schema<IKOT>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: 'TableSession',
      required: true,
      index: true,
    },
    tableNumber: { type: String, required: true },
    kotNumber: { type: Number, required: true },
    items: [
      {
        menuItemId: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, required: true, min: 1 },
        note: { type: String, trim: true },
      },
    ],
    source: { type: String, enum: ['QR', 'STAFF'], default: 'QR' },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'PREPARING', 'SERVED', 'REJECTED'],
      default: 'PENDING',
    },
  },
  { timestamps: true }
);

export const KOT = mongoose.model<IKOT>('KOT', kotSchema);