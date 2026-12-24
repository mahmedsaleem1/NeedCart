import mongoose, { Schema } from 'mongoose';

const checkoutSchema = new Schema({
  buyerId: {
    type: Schema.Types.ObjectId,
    ref: 'Buyer',
    required: true,
    index: true
  },
  orderIds: [{
    type: Schema.Types.ObjectId,
    ref: 'Order',
    required: true
  }],
  transactionIds: [{
    type: Schema.Types.ObjectId,
    ref: 'Transaction',
    required: true
  }],
  address: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  totalPrice: {
    type: Number,
    required: true,
    min: 0
  },
  paymentMethod: {
    type: String,
    enum: ['stripe', 'cod'],
    required: true
  },
  idempotencyKey: {
    type: String,
    required: true
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'expired', 'partially_refunded', 'refunded'],
    default: 'pending'
  },
  stripeSessionId: {
    type: String,
    unique: true,
    sparse: true
  },
  stripePaymentIntentId: {
    type: String,
    default: null
  },
  expiresAt: {
    type: Date,
    default: null
  },
  settledAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

checkoutSchema.index({ buyerId: 1, idempotencyKey: 1 }, { unique: true });

export const Checkout = mongoose.model('Checkout', checkoutSchema);
