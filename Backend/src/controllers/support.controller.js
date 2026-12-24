import mongoose from 'mongoose';
import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Order, Seller, SupportTicket } from '../models/index.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateSupportCaches } from '../services/cache.service.js';

const getActor = async (uid) => {
    const buyer = await Buyer.findOne({ firebaseUID: uid }).select('_id');
    if (buyer) return { buyerId: buyer._id, role: 'buyer' };
    const seller = await Seller.findOne({ firebaseUID: uid }).select('_id');
    if (seller) return { sellerId: seller._id, role: 'seller' };
    throw new apiError(403, 'A buyer or seller account is required');
};

export const createTicket = asyncHandler(async (req, res) => {
    const actor = await getActor(req.user.uid);
    const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
    const body = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    const category = req.body.category || 'other';
    const allowedCategories = ['account', 'order', 'payment', 'product', 'other'];
    if (!subject || subject.length > 120 || !body || body.length > 4000) {
        throw new apiError(400, 'Subject and message are required and must be within the allowed length');
    }
    if (!allowedCategories.includes(category)) throw new apiError(400, 'Invalid support category');

    let orderId = null;
    if (req.body.orderId) {
        if (!mongoose.isValidObjectId(req.body.orderId)) throw new apiError(400, 'Invalid order id');
        const orderFilter = { _id: req.body.orderId };
        if (actor.buyerId) orderFilter.buyerId = actor.buyerId;
        if (actor.sellerId) orderFilter.sellerId = actor.sellerId;
        const order = await Order.findOne(orderFilter).select('_id');
        if (!order) throw new apiError(404, 'Order not found');
        orderId = order._id;
    }

    const ticket = await SupportTicket.create({
        ...actor,
        createdByUid: req.user.uid,
        subject,
        category,
        orderId,
        messages: [{ senderUid: req.user.uid, senderRole: actor.role, body }]
    });
    await invalidateSupportCaches();
    return res.status(201).json(new apiResponse(201, ticket, 'Support ticket created'));
});

export const getMyTickets = asyncHandler(async (req, res) => {
    const actor = await getActor(req.user.uid);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const cacheKey = makeCacheKey('support', `tickets:${actor.buyerId || actor.sellerId}:${page}:${limit}`);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Support tickets fetched'));

    const filter = actor.buyerId ? { buyerId: actor.buyerId } : { sellerId: actor.sellerId };
    const [tickets, total] = await Promise.all([
        SupportTicket.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit),
        SupportTicket.countDocuments(filter)
    ]);
    const data = { tickets, total, page, limit };
    await setCache(cacheKey, data, CacheTTL.short);
    return res.status(200).json(new apiResponse(200, data, 'Support tickets fetched'));
});

export const getMyTicket = asyncHandler(async (req, res) => {
    const actor = await getActor(req.user.uid);
    if (!mongoose.isValidObjectId(req.params.ticketId)) throw new apiError(400, 'Invalid ticket id');
    const filter = actor.buyerId
        ? { _id: req.params.ticketId, buyerId: actor.buyerId }
        : { _id: req.params.ticketId, sellerId: actor.sellerId };
    const ticket = await SupportTicket.findOne(filter);
    if (!ticket) throw new apiError(404, 'Support ticket not found');
    return res.status(200).json(new apiResponse(200, ticket, 'Support ticket fetched'));
});

export const addCustomerMessage = asyncHandler(async (req, res) => {
    const actor = await getActor(req.user.uid);
    if (!mongoose.isValidObjectId(req.params.ticketId)) throw new apiError(400, 'Invalid ticket id');
    const body = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!body || body.length > 4000) throw new apiError(400, 'Message is required and must be 4000 characters or fewer');
    const filter = actor.buyerId
        ? { _id: req.params.ticketId, buyerId: actor.buyerId }
        : { _id: req.params.ticketId, sellerId: actor.sellerId };
    const ticket = await SupportTicket.findOne(filter);
    if (!ticket) throw new apiError(404, 'Support ticket not found');
    if (ticket.status === 'closed') throw new apiError(409, 'Closed tickets cannot receive new messages');
    ticket.messages.push({ senderUid: req.user.uid, senderRole: actor.role, body });
    ticket.status = 'open';
    await ticket.save();
    await invalidateSupportCaches();
    return res.status(200).json(new apiResponse(200, ticket, 'Message added to ticket'));
});

export const getAdminTickets = asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const filter = ['open', 'in_progress', 'waiting_for_customer', 'resolved', 'closed'].includes(req.query.status)
        ? { status: req.query.status }
        : {};
    const cacheKey = makeCacheKey('support', `admin-tickets:${req.query.status || 'all'}:${page}:${limit}`);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Support queue fetched'));

    const [tickets, total] = await Promise.all([
        SupportTicket.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit),
        SupportTicket.countDocuments(filter)
    ]);
    const data = { tickets, total, page, limit };
    await setCache(cacheKey, data, CacheTTL.short);
    return res.status(200).json(new apiResponse(200, data, 'Support queue fetched'));
});

export const updateAdminTicket = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.ticketId)) throw new apiError(400, 'Invalid ticket id');
    const ticket = await SupportTicket.findById(req.params.ticketId);
    if (!ticket) throw new apiError(404, 'Support ticket not found');

    const allowedStatuses = ['open', 'in_progress', 'waiting_for_customer', 'resolved', 'closed'];
    if (req.body.status && !allowedStatuses.includes(req.body.status)) throw new apiError(400, 'Invalid ticket status');
    if (req.body.message !== undefined) {
        const body = typeof req.body.message === 'string' ? req.body.message.trim() : '';
        if (!body || body.length > 4000) throw new apiError(400, 'Admin message is required and must be 4000 characters or fewer');
        ticket.messages.push({ senderUid: req.user.uid, senderRole: 'admin', body });
    }
    if (req.body.status) ticket.status = req.body.status;
    await ticket.save();
    await invalidateSupportCaches();
    return res.status(200).json(new apiResponse(200, ticket, 'Support ticket updated'));
});
