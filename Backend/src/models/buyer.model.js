import mongoose, {Schema} from 'mongoose';

const buyerSchema = new Schema({
  email : {
    type : String,
    required : true,
    unique : true,
    trim : true,
    lowercase : true,
  },
  firebaseUID : {
    type : String,
    required : true,
    unique : true,
  },
  displayName: {
    type: String,
    trim: true,
    maxlength: 80,
    default: ''
  },
  phone: {
    type: String,
    trim: true,
    maxlength: 30,
    default: ''
  },
  defaultShippingAddress: {
    type: String,
    trim: true,
    maxlength: 500,
    default: ''
  },
}, {
  timestamps : true,
});

export const Buyer = mongoose.model('Buyer', buyerSchema);