import mongoose, { Document, Schema } from 'mongoose';

export interface ITable extends Document {
  restaurantId: mongoose.Types.ObjectId;
  tableNumber: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'BILLING';
  currentSessionId: mongoose.Types.ObjectId | null;
  activePin?: string;
}

const tableSchema = new Schema<ITable>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    tableNumber: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['AVAILABLE', 'OCCUPIED', 'BILLING'],
      default: 'AVAILABLE',
    },
    currentSessionId: {
      type: Schema.Types.ObjectId,
      ref: 'TableSession',
      default: null,
    },
    activePin: { type: String },
  },
  { timestamps: true }
);

tableSchema.index({ restaurantId: 1, tableNumber: 1 }, { unique: true });

export const Table = mongoose.model<ITable>('Table', tableSchema);