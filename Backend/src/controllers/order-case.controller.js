import mongoose from 'mongoose';
import { stripe } from '../config/stripe.js';
import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Order, OrderCase, Seller, Transaction } from '../models/index.js';
import { finalizeStripeRefund, syncCheckoutRefundStatus } from '../services/refund.service.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateSupportCaches, invalidateUserCaches } from '../services/cache.service.js';

const activeStatuses = ['requested', 'under_review', 'approved', 'refund_processing'];

const getActor = async (uid) => {
    const buyer = await Buyer.findOne({ firebaseUID: uid }).select('_id');
    if (buyer) return { buyerId: buyer._id, role: 'buyer' };
    const seller = await Seller.findOne({ firebaseUID: uid }).select('_id');
    if (seller) return { sellerId: seller._id, role: 'seller' };
    throw new apiError(403, 'A buyer or seller account is required');
};

export const createOrderCase = asyncHandler(async (req, res) => {
    const actor = await getActor(req.user.uid);
    const { type, reason, description } = req.body;
    if (!['return', 'refund', 'dispute'].includes(type)) throw new apiError(400, 'Case type must be return, refund, or dispute');
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 100) throw new apiError(400, 'A reason of 100 characters or fewer is required');
    if (typeof description !== 'string' || !description.trim() || description.trim().length > 3000) throw new apiError(400, 'A description of 3000 characters or fewer is required');
    if (!mongoose.isValidObjectId(req.params.orderId)) throw new apiError(400, 'Invalid order id');

    const orderFilter = { _id: req.params.orderId };
    if (actor.buyerId) orderFilter.buyerId = actor.buyerId;
    if (actor.sellerId) orderFilter.sellerId = actor.sellerId;
    const order = await Order.findOne(orderFilter);
    if (!order) throw new apiError(404, 'Order not found');
    if (type !== 'dispute' && actor.role !== 'buyer') throw new apiError(403, 'Only the buyer can request a return or refund');
    if (type !== 'dispute') {
        if (order.status !== 'delivered' || !order.deliveredAt) throw new apiError(409, 'Returns and refunds are available only for delivered orders');
        const returnDeadline = new Date(order.deliveredAt.getTime() + 14 * 24 * 60 * 60 * 1000);
        if (Date.now() > returnDeadline.getTime()) throw new apiError(409, 'The 14-day return window has passed');
    }

    const duplicate = await OrderCase.findOne({
        orderId: order._id,
        status: { $in: activeStatuses }
    });
    if (duplicate) throw new apiError(409, 'An active case already exists for this order');
    const completedRefunds = await OrderCase.find({ orderId: order._id, status: 'refunded' });
    if (completedRefunds.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0) >= order.totalPrice) {
        throw new apiError(409, 'This order has already been fully refunded');
    }

    const orderCase = await OrderCase.create({
        orderId: order._id,
        buyerId: order.buyerId,
        sellerId: order.sellerId,
        type,
        reason: reason.trim(),
        description: description.trim()
    });
    await invalidateSupportCaches();
    await invalidateUserCaches(uid, actor.buyerId?.toString() || actor.sellerId?.toString());
    return res.status(201).json(new apiResponse(201, orderCase, 'Order case submitted'));
});

export const getMyOrderCases = asyncHandler(async (req, res) => {
    const actor = await getActor(req.user.uid);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const cacheKey = makeCacheKey('support', `cases:${actor.buyerId || actor.sellerId}:${page}:${limit}`);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Order cases fetched'));

    const filter = actor.buyerId ? { buyerId: actor.buyerId } : { sellerId: actor.sellerId };
    const [cases, total] = await Promise.all([
        OrderCase.find(filter).populate('orderId', 'status totalPrice createdAt deliveredAt')
            .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        OrderCase.countDocuments(filter)
    ]);
    const data = { cases, total, page, limit };
    await setCache(cacheKey, data, CacheTTL.short);
    return res.status(200).json(new apiResponse(200, data, 'Order cases fetched'));
});

export const getAdminOrderCases = asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const cacheKey = makeCacheKey('support', `admin-cases:${req.query.status || 'all'}:${page}:${limit}`);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Order case queue fetched'));

    const filter = ['requested', 'under_review', 'approved', 'rejected', 'refund_processing', 'refunded', 'resolved'].includes(req.query.status)
        ? { status: req.query.status }
        : {};
    const [cases, total] = await Promise.all([
        OrderCase.find(filter).populate({
            path: 'orderId',
            select: 'status totalPrice transactionId',
            populate: { path: 'transactionId', select: 'paymentMethod' }
        })
            .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        OrderCase.countDocuments(filter)
    ]);
    const orderIds = cases.map((item) => item.orderId?._id).filter(Boolean);
    const refunds = await OrderCase.aggregate([
        { $match: { orderId: { $in: orderIds }, status: 'refunded' } },
        { $group: { _id: '$orderId', totalRefunded: { $sum: '$refundAmount' } } }
    ]);
    const refundedByOrder = new Map(refunds.map((item) => [item._id.toString(), item.totalRefunded]));
    const casesWithBalance = cases.map((item) => {
        const order = item.orderId;
        if (!order) {
            return {
                ...item.toObject(),
                remainingRefundable: 0
            };
        }
        const totalRefunded = refundedByOrder.get(order._id.toString()) || 0;
        return {
            ...item.toObject(),
            remainingRefundable: Math.max(0, Number(order.totalPrice) - totalRefunded)
        };
    });
    const data = { cases: casesWithBalance, total, page, limit };
    await setCache(cacheKey, data, CacheTTL.short);
    return res.status(200).json(new apiResponse(200, data, 'Order case queue fetched'));
});

export const decideOrderCase = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.caseId)) throw new apiError(400, 'Invalid case id');
    const orderCase = await OrderCase.findById(req.params.caseId);
    if (!orderCase) throw new apiError(404, 'Order case not found');
    if (!['requested', 'under_review'].includes(orderCase.status)) throw new apiError(409, 'This case has already been decided');

    const decision = req.body.decision;
    if (!['approve', 'reject', 'resolve'].includes(decision)) throw new apiError(400, 'Decision must be approve, reject, or resolve');
    orderCase.adminId = req.admin._id;
    orderCase.adminNote = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 2000) : '';

    if (decision === 'reject') {
        orderCase.status = 'rejected';
        orderCase.resolvedAt = new Date();
        await orderCase.save();
        await invalidateSupportCaches();
        await invalidateUserCaches(null, orderCase.buyerId.toString());
        return res.status(200).json(new apiResponse(200, orderCase, 'Case rejected'));
    }
    if (orderCase.type === 'dispute') {
        orderCase.status = 'resolved';
        orderCase.resolvedAt = new Date();
        await orderCase.save();
        await invalidateSupportCaches();
        await invalidateUserCaches(null, orderCase.buyerId.toString());
        return res.status(200).json(new apiResponse(200, orderCase, 'Dispute resolved'));
    }

    const order = await Order.findById(orderCase.orderId);
    const transaction = order ? await Transaction.findById(order.transactionId) : null;
    if (!order || !transaction) throw new apiError(404, 'Order payment details not found');
    const refundAmount = Number(req.body.refundAmount ?? order.totalPrice);
    const refundedCases = await OrderCase.find({ orderId: order._id, status: 'refunded' });
    const alreadyRefunded = refundedCases.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
    const remainingRefundable = Math.max(0, order.totalPrice - alreadyRefunded);
    if (!Number.isFinite(refundAmount) || refundAmount <= 0 || refundAmount > remainingRefundable) {
        throw new apiError(400, 'Refund amount must be greater than zero and no more than the remaining refundable balance');
    }
    orderCase.refundAmount = refundAmount;
    orderCase.status = 'approved';

    if (transaction.paymentMethod === 'cod') {
        await orderCase.save();
        await invalidateSupportCaches();
        await invalidateUserCaches(null, orderCase.buyerId.toString());
        return res.status(200).json(new apiResponse(200, orderCase, 'Case approved; issue the COD refund manually and record its reference'));
    }
    if (!transaction.stripePaymentIntentId || transaction.paymentStatus !== 'paid') {
        throw new apiError(409, 'A verified paid Stripe transaction is required before refunding');
    }

    orderCase.status = 'refund_processing';
    orderCase.refundAttempt += 1;
    await orderCase.save();
    let refund;
    try {
        refund = await stripe.refunds.create({
            payment_intent: transaction.stripePaymentIntentId,
            amount: Math.round(refundAmount * 100),
            metadata: { orderCaseId: orderCase._id.toString(), orderId: order._id.toString() }
        }, { idempotencyKey: `needcart-refund-${orderCase._id}-${orderCase.refundAttempt}` });
    } catch (error) {
        orderCase.status = 'under_review';
        await orderCase.save();
        throw error;
    }
    const finalizedCase = await finalizeStripeRefund(refund);
    await invalidateSupportCaches();
    await invalidateUserCaches(null, orderCase.buyerId.toString());
    const message = refund.status === 'succeeded'
        ? 'Stripe refund issued successfully'
        : refund.status === 'failed' || refund.status === 'canceled'
            ? 'Stripe refund failed; the case is available for review and retry'
            : 'Stripe refund is processing';
    return res.status(200).json(new apiResponse(200, finalizedCase || orderCase, message));
});

export const recordManualRefund = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.caseId)) throw new apiError(400, 'Invalid case id');
    const reference = typeof req.body.reference === 'string' ? req.body.reference.trim() : '';
    if (!reference || reference.length > 120) throw new apiError(400, 'A manual refund reference of 120 characters or fewer is required');

    const orderCase = await OrderCase.findById(req.params.caseId);
    if (!orderCase) throw new apiError(404, 'Order case not found');
    if (orderCase.status !== 'approved') throw new apiError(409, 'Only approved COD cases can be marked refunded');
    const order = await Order.findById(orderCase.orderId);
    const transaction = order ? await Transaction.findById(order.transactionId) : null;
    if (!transaction || transaction.paymentMethod !== 'cod') throw new apiError(400, 'This case is not for a COD order');

    orderCase.manualRefundReference = reference;
    orderCase.status = 'refunded';
    orderCase.resolvedAt = new Date();
    orderCase.adminId = req.admin._id;
    await orderCase.save();
    const refundedCases = await OrderCase.find({ orderId: order._id, status: 'refunded' });
    const totalRefunded = refundedCases.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
    transaction.paymentStatus = totalRefunded >= transaction.totalPrice ? 'refunded' : 'partially_refunded';
    await transaction.save();
    await syncCheckoutRefundStatus(transaction);
    await invalidateSupportCaches();
    await invalidateUserCaches(null, orderCase.buyerId.toString());
    return res.status(200).json(new apiResponse(200, orderCase, 'Manual COD refund recorded'));
});
