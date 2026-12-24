import mongoose, {Schema} from 'mongoose';

const productSchema = new Schema({
    sellerId:{
        type: Schema.Types.ObjectId,
        ref: 'Seller',
        required: true,
    },
    title:{
        type: String,
        required: true,
    },
    description:{
        type: String,
        required: true,
    },
    image: {
        type: String,
        required: true,
    },
    category: {
        type: String,
        enum: ['Electronics', 'Clothing', 'Books', 'Home', 'Beauty', 'Sports', 'Toys', 'Others'],
        required: true,
    },
    price:{
        type: Number,
        required: true,
    },
    availableStock:{
        type: Number,
        required: true,
    }
}, {
  timestamps : true,
});

productSchema.index({ category: 1, price: 1, availableStock: 1, createdAt: -1 });
productSchema.index({ sellerId: 1, createdAt: -1 });

export const Product = mongoose.model('Product', productSchema);