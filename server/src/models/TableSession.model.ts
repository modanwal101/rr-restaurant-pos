import mongoose, { Document, Schema } from 'mongoose';

export interface ITableSession extends Document {
  restaurantId: mongoose.Types.ObjectId;
  tableId: mongoose.Types.ObjectId | null;
  tableNumber: string;
  sessionType: 'DINE_IN' | 'TAKEAWAY';
  tokenNumber?: number;
  status: 'OPEN' | 'BILLING' | 'CLOSED';
  customerPhone?: string;
}

const tableSessionSchema = new Schema<ITableSession>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    tableId: {
      type: Schema.Types.ObjectId,
      ref: 'Table',
      default: null,
    },
    tableNumber: { type: String, required: true },
    sessionType: {
      type: String,
      enum: ['DINE_IN', 'TAKEAWAY'],
      default: 'DINE_IN',
    },
    tokenNumber: { type: Number },
    status: {
      type: String,
      enum: ['OPEN', 'BILLING', 'CLOSED'],
      default: 'OPEN',
      index: true,
    },
    customerPhone: { type: String, trim: true },
  },
  { timestamps: true }
);

export const TableSession = mongoose.model<ITableSession>('TableSession', tableSessionSchema);