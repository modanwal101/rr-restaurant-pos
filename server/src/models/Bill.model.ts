import mongoose, { Document, Schema } from 'mongoose';

export interface IBillItem {
  name: string;
  price: number;
  quantity: number;
  total: number;
}

export interface IBill extends Document {
  restaurantId: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId;
  billNumber: string;
  tableNumber: string;
  sessionType: 'DINE_IN' | 'TAKEAWAY';
  items: IBillItem[];
  subTotal: number;
  discount: number;
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  gstPercentage: number;
  gstAmount: number;
  roundOff: number;
  grandTotal: number;
  paymentMode: 'PENDING' | 'CASH' | 'UPI' | 'CARD' | 'SPLIT';
  splitDetails?: {
    cash: number;
    upi: number;
  };
  paymentStatus: 'UNPAID' | 'PAID' | 'VOID';
  voidReason?: string;
  customerPhone?: string;
  customerName?: string;
}

const billSchema = new Schema<IBill>(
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
    },
    billNumber: { type: String, required: true },
    tableNumber: { type: String, required: true },
    sessionType: { type: String, enum: ['DINE_IN', 'TAKEAWAY'], default: 'DINE_IN' },
    items: [
      {
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, required: true },
        total: { type: Number, required: true },
      },
    ],
    subTotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    taxType: { type: String, enum: ['INCLUSIVE', 'EXCLUSIVE'], default: 'EXCLUSIVE' },
    gstPercentage: { type: Number, default: 5 },
    gstAmount: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    paymentMode: {
      type: String,
      enum: ['PENDING', 'CASH', 'UPI', 'CARD', 'SPLIT'],
      default: 'PENDING',
    },
    splitDetails: {
      cash: { type: Number, default: 0 },
      upi: { type: Number, default: 0 },
    },
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PAID', 'VOID'],
      default: 'UNPAID',
      index: true,
    },
    voidReason: { type: String, trim: true },
    customerPhone: { type: String, trim: true },
    customerName: { type: String, trim: true },
  },
  { timestamps: true }
);

billSchema.index({ restaurantId: 1, billNumber: 1 }, { unique: true });

export const Bill = mongoose.model<IBill>('Bill', billSchema);