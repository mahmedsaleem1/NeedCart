import mongoose from 'mongoose';
import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Cart, Product } from '../models/index.js';
import { createCartCheckout, getMyCheckout } from '../services/checkout.service.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateUserCaches } from '../services/cache.service.js';

const getBuyer = async (uid) => {
    const buyer = await Buyer.findOne({ firebaseUID: uid });
    if (!buyer) throw new apiError(403, 'Only buyers can manage a cart');
    return buyer;
};

export const getCart = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    const cacheKey = makeCacheKey('cart', `buyer:${buyer._id}`);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Cart fetched successfully'));

    const cart = await Cart.findOneAndUpdate(
        { buyerId: buyer._id },
        { $setOnInsert: { buyerId: buyer._id } },
        { new: true, upsert: true }
    ).populate('items.productId');
    await setCache(cacheKey, cart, CacheTTL.short);
    return res.status(200).json(new apiResponse(200, cart, 'Cart fetched successfully'));
});

export const addCartItem = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    const { productId } = req.params;
    const quantity = Number(req.body.quantity ?? 1);
    if (!mongoose.isValidObjectId(productId)) throw new apiError(400, 'Invalid product id');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        throw new apiError(400, 'Quantity must be an integer from 1 to 99');
    }

    const product = await Product.findById(productId);
    if (!product) throw new apiError(404, 'Product not found');
    if (product.availableStock < quantity) throw new apiError(409, 'Requested quantity is not available');

    await Cart.findOneAndUpdate(
        { buyerId: buyer._id },
        { $setOnInsert: { buyerId: buyer._id } },
        { new: true, upsert: true }
    );

    const updatedCart = await Cart.findOneAndUpdate({
        buyerId: buyer._id,
        items: { $elemMatch: { productId: product._id, quantity: { $lte: product.availableStock - quantity } } }
    }, { $inc: { 'items.$.quantity': quantity } }, { new: true });
    if (updatedCart) {
        await invalidateUserCaches(req.user.uid, buyer._id.toString());
        return res.status(200).json(new apiResponse(200, await updatedCart.populate('items.productId'), 'Cart updated successfully'));
    }

    const addedCart = await Cart.findOneAndUpdate({
        buyerId: buyer._id,
        items: { $not: { $elemMatch: { productId: product._id } } }
    }, { $push: { items: { productId: product._id, quantity } } }, { new: true }).populate('items.productId');
    if (addedCart) {
        await invalidateUserCaches(req.user.uid, buyer._id.toString());
        return res.status(200).json(new apiResponse(200, addedCart, 'Item added to cart'));
    }

    const currentProduct = await Product.findById(productId).select('availableStock');
    if (!currentProduct || currentProduct.availableStock < quantity) {
        throw new apiError(409, 'Requested quantity is not available');
    }
    const retriedCart = await Cart.findOneAndUpdate({
        buyerId: buyer._id,
        items: { $elemMatch: { productId: product._id, quantity: { $lte: currentProduct.availableStock - quantity } } }
    }, { $inc: { 'items.$.quantity': quantity } }, { new: true }).populate('items.productId');
    if (!retriedCart) throw new apiError(409, 'Requested quantity exceeds available stock');
    await invalidateUserCaches(req.user.uid, buyer._id.toString());
    return res.status(200).json(new apiResponse(200, retriedCart, 'Cart updated successfully'));
});

export const updateCartItem = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    const { productId } = req.params;
    const quantity = Number(req.body.quantity);
    if (!mongoose.isValidObjectId(productId)) throw new apiError(400, 'Invalid product id');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        throw new apiError(400, 'Quantity must be an integer from 1 to 99');
    }
    const product = await Product.findById(productId);
    if (!product) throw new apiError(404, 'Product not found');
    if (quantity > product.availableStock) throw new apiError(409, 'Requested quantity exceeds available stock');

    const cart = await Cart.findOneAndUpdate(
        { buyerId: buyer._id, items: { $elemMatch: { productId: product._id } } },
        { $set: { 'items.$.quantity': quantity } },
        { new: true }
    ).populate('items.productId');
    if (!cart) throw new apiError(404, 'Cart item not found');
    await invalidateUserCaches(req.user.uid, buyer._id.toString());
    return res.status(200).json(new apiResponse(200, cart, 'Cart item quantity updated'));
});

export const removeCartItem = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    if (!mongoose.isValidObjectId(req.params.productId)) throw new apiError(400, 'Invalid product id');
    const cart = await Cart.findOneAndUpdate(
        { buyerId: buyer._id },
        { $pull: { items: { productId: req.params.productId } } },
        { new: true }
    ).populate('items.productId');
    await invalidateUserCaches(req.user.uid, buyer._id.toString());
    return res.status(200).json(new apiResponse(200, cart, 'Cart item removed'));
});

export const clearCart = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    const cart = await Cart.findOneAndUpdate(
        { buyerId: buyer._id },
        { $set: { items: [] } },
        { new: true, upsert: true }
    );
    await invalidateUserCaches(req.user.uid, buyer._id.toString());
    return res.status(200).json(new apiResponse(200, cart, 'Cart cleared'));
});

export const checkoutCart = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    const paymentMethod = req.body.paymentMethod;
    const result = await createCartCheckout({
        buyer,
        address: req.body.address,
        paymentMethod,
        idempotencyKey: req.get('Idempotency-Key')
    });
    return res.status(201).json(new apiResponse(201, result, 'Checkout created successfully'));
});

export const getCheckoutStatus = asyncHandler(async (req, res) => {
    const buyer = await getBuyer(req.user.uid);
    const checkout = await getMyCheckout(buyer._id, req.params.checkoutId);
    return res.status(200).json(new apiResponse(200, checkout, 'Checkout status fetched successfully'));
});
