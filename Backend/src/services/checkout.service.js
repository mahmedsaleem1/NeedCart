import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { stripe } from '../config/stripe.js';
import apiError from '../utills/apiError.js';
import {
    Cart,
    Checkout,
    EscrowPayout,
    Offer,
    Order,
    Post,
    Product,
    Transaction
} from '../models/index.js';
import { createEscrowPayoutForOrder } from './escrow.service.js';
import { invalidateProductCaches, invalidateUserCaches, makeCacheKey, deleteCache } from './cache.service.js';

const getBackendUrl = () => (process.env.LOCAL_URL || 'http://localhost:8000').replace(/\/$/, '');

export const createCartCheckout = async ({ buyer, address, paymentMethod, idempotencyKey }) => {
    if (typeof address !== 'string' || !address.trim() || address.trim().length > 500) {
        throw new apiError(400, 'A delivery address of 500 characters or fewer is required');
    }
    if (!['stripe', 'cod'].includes(paymentMethod)) {
        throw new apiError(400, 'Payment method must be stripe or cod');
    }

    const requestKey = typeof idempotencyKey === 'string' && idempotencyKey.length <= 120
        ? idempotencyKey
        : randomUUID();
    const previousCheckout = await Checkout.findOne({ buyerId: buyer._id, idempotencyKey: requestKey });
    if (previousCheckout) {
        if (previousCheckout.paymentMethod === 'stripe' && previousCheckout.stripeSessionId) {
            const session = await stripe.checkout.sessions.retrieve(previousCheckout.stripeSessionId);
            if (previousCheckout.paymentStatus === 'pending' && session.status === 'open') {
                return { checkout: previousCheckout, url: session.url };
            }
            return { checkout: previousCheckout };
        }
        return { checkout: previousCheckout, orders: await Order.find({ _id: { $in: previousCheckout.orderIds } }) };
    }

    const cart = await Cart.findOne({ buyerId: buyer._id }).populate('items.productId');
    const items = (cart?.items || []).filter((item) => item.productId);
    if (!items.length) throw new apiError(400, 'Your cart is empty');

    const catalog = [];
    for (const item of items) {
        const product = await Product.findById(item.productId._id);
        if (!product) throw new apiError(404, 'A product in your cart is no longer available');
        if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > product.availableStock) {
            throw new apiError(409, `${product.title} does not have enough stock`);
        }
        catalog.push({
            productId: product._id,
            sellerId: product.sellerId,
            title: product.title,
            description: product.description,
            price: Math.round(Number(product.price) * 100) / 100,
            priceInMinorUnits: Math.round(Number(product.price) * 100),
            quantity: item.quantity
        });
    }

    const totalPrice = catalog.reduce((sum, item) => sum + item.priceInMinorUnits * item.quantity, 0) / 100;
    const checkout = await Checkout.create({
        buyerId: buyer._id,
        orderIds: [],
        transactionIds: [],
        address: address.trim(),
        totalPrice,
        paymentMethod,
        idempotencyKey: requestKey,
        expiresAt: paymentMethod === 'stripe' ? new Date(Date.now() + 30 * 60 * 1000) : null
    });

    const reservedProducts = [];
    const createdOrderIds = [];
    const createdTransactionIds = [];
    let stripeSessionCreated = false;

    try {
        for (const item of catalog) {
            const reservedProduct = await Product.findOneAndUpdate(
                { _id: item.productId, availableStock: { $gte: item.quantity } },
                { $inc: { availableStock: -item.quantity } },
                { new: true }
            );
            if (!reservedProduct) throw new apiError(409, `${item.title} is no longer available in the requested quantity`);
            reservedProducts.push({ productId: item.productId, quantity: item.quantity });

            const lineTotal = item.priceInMinorUnits * item.quantity / 100;
            const transaction = await Transaction.create({
                buyerId: buyer._id,
                sellerId: item.sellerId,
                productId: item.productId,
                totalPrice: lineTotal,
                paymentMethod,
                checkoutId: checkout._id
            });
            createdTransactionIds.push(transaction._id);

            const order = await Order.create({
                buyerId: buyer._id,
                sellerId: item.sellerId,
                address: checkout.address,
                status: paymentMethod === 'cod' ? 'confirmed' : 'pending',
                transactionId: transaction._id,
                checkoutId: checkout._id,
                productId: item.productId,
                quantity: item.quantity,
                totalPrice: lineTotal
            });
            createdOrderIds.push(order._id);

            if (paymentMethod === 'stripe') {
                await createEscrowPayoutForOrder(order);
            }
        }

        checkout.orderIds = createdOrderIds;
        checkout.transactionIds = createdTransactionIds;
        await checkout.save();

        if (paymentMethod === 'cod') {
            await removePurchasedCartItems(checkout);
            return {
                checkout,
                orders: await Order.find({ _id: { $in: createdOrderIds } }).populate('productId', 'title image price')
            };
        }

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            mode: 'payment',
            line_items: catalog.map((item) => ({
                price_data: {
                    currency: 'pkr',
                    product_data: { name: item.title, description: item.description || '' },
                    unit_amount: item.priceInMinorUnits
                },
                quantity: item.quantity
            })),
            metadata: {
                checkoutId: checkout._id.toString(),
                buyerId: buyer._id.toString()
            },
            expires_at: Math.floor(checkout.expiresAt.getTime() / 1000),
            success_url: `${getBackendUrl()}/item/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${getBackendUrl()}/item/cancel?session_id={CHECKOUT_SESSION_ID}`
        }, { idempotencyKey: `needcart-checkout-${checkout._id}` });

        stripeSessionCreated = true;
        checkout.stripeSessionId = session.id;
        await checkout.save();
        return { checkout, url: session.url };
    } catch (error) {
        if (stripeSessionCreated) throw error;
        if (reservedProducts.length) {
            await Promise.all(reservedProducts.map(({ productId, quantity }) =>
                Product.updateOne({ _id: productId }, { $inc: { availableStock: quantity } })
            ));
        }
        if (createdOrderIds.length) {
            await EscrowPayout.deleteMany({ orderId: { $in: createdOrderIds } });
            await Order.deleteMany({ _id: { $in: createdOrderIds } });
        }
        if (createdTransactionIds.length) {
            await Transaction.deleteMany({ _id: { $in: createdTransactionIds } });
        }
        await Checkout.deleteOne({ _id: checkout._id });
        throw error;
    }
};

const releaseStockForOrder = async (order) => {
    if (order.status !== 'cancelled') {
        if (order.productId) {
            await Product.updateOne(
                { _id: order.productId },
                { $inc: { availableStock: order.quantity } }
            );
        }
        order.status = 'cancelled';
        order.cancelledAt = new Date();
    }
    await order.save();
    await EscrowPayout.updateOne({ orderId: order._id, escrowStatus: 'held' }, { $set: { escrowStatus: 'cancelled' } });
};

const removePurchasedCartItems = async (checkout) => {
    for (const orderId of checkout.orderIds) {
        const order = await Order.findById(orderId).select('productId quantity');
        if (!order?.productId) continue;

        const decremented = await Cart.updateOne({
            buyerId: checkout.buyerId,
            items: { $elemMatch: { productId: order.productId, quantity: { $gt: order.quantity } } }
        }, { $inc: { 'items.$.quantity': -order.quantity } });
        if (!decremented.matchedCount) {
            await Cart.updateOne({
                buyerId: checkout.buyerId,
                items: { $elemMatch: { productId: order.productId, quantity: order.quantity } }
            }, { $pull: { items: { productId: order.productId } } });
        }
    }
};

const settleOrder = async ({ order, transaction, paid, paymentIntentId }) => {
    if (paid) {
        if (order.status === 'cancelled') throw new apiError(409, 'A cancelled order cannot be paid');
        transaction.paymentStatus = 'paid';
        transaction.stripePaymentIntentId = paymentIntentId || transaction.stripePaymentIntentId;
        await transaction.save();
        if (order.status === 'pending') {
            order.status = 'confirmed';
            await order.save();
        }
        if (order.postId && transaction.offerId) {
            const offer = await Offer.findById(transaction.offerId);
            const post = await Post.findById(order.postId);
            if (offer && post && offer.status === 'pending' && post.status === 'open') {
                offer.status = 'accepted';
                post.status = 'closed';
                await Promise.all([offer.save(), post.save()]);
            }
        }
        await invalidateProductCaches(order.productId?.toString());
        await invalidateUserCaches(null, order.buyerId?.toString());
        return;
    }

    if (transaction.paymentStatus === 'paid') return;
    transaction.paymentStatus = 'failed';
    await transaction.save();
    await releaseStockForOrder(order);
};

export const settleStripeSession = async (session, eventType) => {
    const checkout = session.metadata?.checkoutId
        ? await Checkout.findById(session.metadata.checkoutId)
        : await Checkout.findOne({ stripeSessionId: session.id });
    if (checkout?.stripeSessionId && checkout.stripeSessionId !== session.id) {
        throw new apiError(409, 'Stripe session does not match the checkout');
    }
    const isPaid = session.payment_status === 'paid';
    const paymentIntentId = typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id;

    if (checkout) {
        if (checkout.paymentStatus === 'paid') return checkout;
        if (isPaid) {
            for (const [index, orderId] of checkout.orderIds.entries()) {
                const order = await Order.findById(orderId);
                const transaction = await Transaction.findById(checkout.transactionIds[index]);
                if (!order || !transaction) throw new apiError(500, 'Checkout records are incomplete');
                await settleOrder({ order, transaction, paid: true, paymentIntentId });
            }
            checkout.paymentStatus = 'paid';
            checkout.stripePaymentIntentId = paymentIntentId;
            checkout.settledAt = new Date();
            await checkout.save();
            await removePurchasedCartItems(checkout);
            return checkout;
        }
        if (eventType === 'checkout.session.expired' || eventType === 'checkout.session.async_payment_failed') {
            if (checkout.paymentStatus !== 'pending') return checkout;
            for (const [index, orderId] of checkout.orderIds.entries()) {
                const order = await Order.findById(orderId);
                const transaction = await Transaction.findById(checkout.transactionIds[index]);
                if (order && transaction) await settleOrder({ order, transaction, paid: false });
            }
            checkout.paymentStatus = eventType === 'checkout.session.expired' ? 'expired' : 'failed';
            checkout.settledAt = new Date();
            await checkout.save();
        }
        return checkout;
    }

    const orderId = session.metadata?.orderId;
    const transactionId = session.metadata?.transactionId;
    if (!orderId || !transactionId) return null;

    const order = await Order.findOne({ _id: orderId, transactionId });
    const transaction = await Transaction.findById(transactionId);
    if (!order || !transaction || transaction.buyerId.toString() !== session.metadata?.buyerId) {
        throw new apiError(404, 'Checkout order was not found');
    }
    await settleOrder({ order, transaction, paid: isPaid, paymentIntentId });
    return order;
};

export const getMyCheckout = async (buyerId, checkoutId) => {
    if (!mongoose.isValidObjectId(checkoutId)) throw new apiError(400, 'Invalid checkout id');
    const checkout = await Checkout.findOne({ _id: checkoutId, buyerId })
        .populate({ path: 'orderIds', populate: { path: 'productId', select: 'title image price' } });
    if (!checkout) throw new apiError(404, 'Checkout not found');
    return checkout;
};
