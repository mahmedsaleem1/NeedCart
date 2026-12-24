import mongoose, { Schema } from 'mongoose';

const orderCaseSchema = new Schema({
  orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  buyerId: { type: Schema.Types.ObjectId, ref: 'Buyer', required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, index: true },
  type: { type: String, enum: ['return', 'refund', 'dispute'], required: true },
  reason: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  status: {
    type: String,
    enum: ['requested', 'under_review', 'approved', 'rejected', 'refund_processing', 'refunded', 'resolved'],
    default: 'requested',
    index: true
  },
  refundAmount: { type: Number, min: 0, default: null },
  refundAttempt: { type: Number, min: 0, default: 0 },
  stripeRefundId: { type: String, default: null },
  manualRefundReference: { type: String, default: null, maxlength: 120 },
  adminId: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
  adminNote: { type: String, trim: true, maxlength: 2000, default: '' },
  resolvedAt: { type: Date, default: null }
}, { timestamps: true });

orderCaseSchema.index({ buyerId: 1, createdAt: -1 });
orderCaseSchema.index({ status: 1, createdAt: -1 });

export const OrderCase = mongoose.model('OrderCase', orderCaseSchema);
