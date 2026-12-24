import { EscrowPayout } from '../models/index.js';

const PLATFORM_PERCENTAGE = 0.10;
const STRIPE_TRANSACTION_FEE = 0.029;
const STRIPE_FIXED_FEE = 0.30;

export const createEscrowPayoutForOrder = async (order) => {
    const totalAmount = Number(order.totalPrice);
    const platformFee = (totalAmount * PLATFORM_PERCENTAGE) +
        (totalAmount * STRIPE_TRANSACTION_FEE) + STRIPE_FIXED_FEE;

    return EscrowPayout.create({
        orderId: order._id,
        totalAmount,
        platformFee,
        netAmount: totalAmount - platformFee
    });
};
