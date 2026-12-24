import { Checkout, Order, OrderCase, Transaction } from '../models/index.js';

export const syncCheckoutRefundStatus = async (transaction) => {
    if (!transaction.checkoutId) return;
    const checkout = await Checkout.findById(transaction.checkoutId);
    if (!checkout) return;
    const transactions = await Transaction.find({ checkoutId: checkout._id });
    if (transactions.length && transactions.every((item) => item.paymentStatus === 'refunded')) {
        checkout.paymentStatus = 'refunded';
    } else if (transactions.some((item) => ['partially_refunded', 'refunded'].includes(item.paymentStatus))) {
        checkout.paymentStatus = 'partially_refunded';
    }
    await checkout.save();
};

export const finalizeStripeRefund = async (refund) => {
    const caseId = refund.metadata?.orderCaseId;
    if (!caseId) return null;

    const orderCase = await OrderCase.findById(caseId);
    if (!orderCase) return null;
    if (refund.status !== 'succeeded') {
        if (refund.status === 'failed' || refund.status === 'canceled') {
            orderCase.status = 'under_review';
            await orderCase.save();
        }
        return orderCase;
    }
    orderCase.stripeRefundId = refund.id;
    orderCase.status = 'refunded';
    orderCase.resolvedAt = orderCase.resolvedAt || new Date();
    await orderCase.save();

    const order = await Order.findById(orderCase.orderId);
    const transaction = order ? await Transaction.findById(order.transactionId) : null;
    if (!transaction) return orderCase;

    const refundedCases = await OrderCase.find({ orderId: order._id, status: 'refunded' });
    const totalRefunded = refundedCases.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
    transaction.paymentStatus = totalRefunded >= transaction.totalPrice ? 'refunded' : 'partially_refunded';
    await transaction.save();

    await syncCheckoutRefundStatus(transaction);

    return orderCase;
};
