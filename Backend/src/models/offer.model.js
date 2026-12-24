import mongoose, {Schema} from 'mongoose';

const offerSchema = new Schema({
  postId: {
    type: Schema.Types.ObjectId,
    ref: 'Post',
    required: true
  },
  senderId: {
    type: Schema.Types.ObjectId,
    ref: 'Seller',
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected', 'withdrawn'],
    default: 'pending'
  },
}, {
  timestamps : true,
});

offerSchema.index({ senderId: 1, createdAt: -1 });
offerSchema.index({ postId: 1, createdAt: -1 });

export const Offer = mongoose.model('Offer', offerSchema);