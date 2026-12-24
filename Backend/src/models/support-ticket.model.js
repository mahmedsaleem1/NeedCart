import mongoose, { Schema } from 'mongoose';

const messageSchema = new Schema({
  senderUid: { type: String, required: true },
  senderRole: { type: String, enum: ['buyer', 'seller', 'admin'], required: true },
  body: { type: String, required: true, trim: true, maxlength: 4000 },
  createdAt: { type: Date, default: Date.now }
}, { _id: true });

const supportTicketSchema = new Schema({
  buyerId: { type: Schema.Types.ObjectId, ref: 'Buyer', default: null, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: 'Seller', default: null, index: true },
  createdByUid: { type: String, required: true },
  subject: { type: String, required: true, trim: true, maxlength: 120 },
  category: {
    type: String,
    enum: ['account', 'order', 'payment', 'product', 'other'],
    default: 'other'
  },
  orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
  status: {
    type: String,
    enum: ['open', 'in_progress', 'waiting_for_customer', 'resolved', 'closed'],
    default: 'open',
    index: true
  },
  messages: { type: [messageSchema], default: [] }
}, { timestamps: true });

supportTicketSchema.index({ status: 1, updatedAt: -1 });

export const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);
