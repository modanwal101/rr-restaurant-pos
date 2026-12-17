import mongoose, { Document, Schema } from 'mongoose';

export interface IAuditLog extends Document {
  restaurantId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  action: 'HIGH_DISCOUNT' | 'BILL_VOID' | 'KOT_REJECTED';
  targetId: string;
  details: string;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    restaurantId: {
      type: Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    staffId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: {
      type: String,
      enum: ['HIGH_DISCOUNT', 'BILL_VOID', 'KOT_REJECTED'],
      required: true,
    },
    targetId: { type: String, required: true },
    details: { type: String, required: true },
  },
  { timestamps: true }
);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);