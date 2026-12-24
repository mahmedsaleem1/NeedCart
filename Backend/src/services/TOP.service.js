import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { createCheckoutSession_INTERNAL } from '../controllers/payment.controller.js';
import { createTransaction_INTERNAL } from '../controllers/transaction.controller.js';
import { createOrder_INTERNAL } from '../controllers/order.controller.js';

export const performTOP = async (req, res) => { 
    // TOP Update: Transaction -> Order -> Payment -> Update
    try {
        // T - Transaction Creation
        const uid = req.user.uid;
        const itemId = req.params.itemId; // Product or Offer ID
        const totalPrice = req.body.totalPrice;
        const quantity = req.body.quantity || 1;
        
        
        const transaction = await createTransaction_INTERNAL(uid, itemId, totalPrice, quantity);

        if (!transaction) {
            throw new apiError(500, 'Transaction creation failed during TOP update.');
        }        

        // O - Order Creation
        const transactionId = transaction.data._id;
        
        const address = req.body.address;

        const order = await createOrder_INTERNAL(uid, transactionId, address, quantity);

        if (!order) {
            throw new apiError(500, 'Order creation failed during TOP update.');
        }
        // P - Payment Processing
        // PAYMENT
        const payment = await createCheckoutSession_INTERNAL(uid, order.data.order._id);

        return res.status(200).json(new apiResponse(200, payment, 'Checkout Session Created Successfully.'));

    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
};