import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Seller, Post, Offer } from '../models/index.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidatePostCaches } from '../services/cache.service.js';

export const createOffer = asyncHandler(async (req, res) => {
    const postId = req.params.postId;
    
    const { amount } = req.body;

    const uid = req.user.uid;
    
    const sender = await Seller.findOne({ firebaseUID: uid });
    
    const post = await Post.findById(postId);

    if (!post) {
        throw new apiError(404, 'Post not found');
    }

    if (post.status === 'closed') {
        throw new apiError(400, 'Cannot create offer for closed post');
    }

    if (!sender) {
        throw new apiError(400, 'You must be logged in to make an offer');
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new apiError(400, 'Offer amount must be greater than zero');
    }

    try {
        const offer = await Offer.create({
            postId,
            senderId: sender._id,
            amount: parsedAmount
        });
        if (offer) {
            await invalidatePostCaches(postId);
            return res
                .status(201)
                .json(new apiResponse(201, offer, 'Offer created successfully'));

        }
    } catch (error) {
        throw new apiError(error.statusCode, error.message );
    }

});

export const getAllOffers = asyncHandler(async (req, res) => { 
    const postId = req.params.postId;

    try {
        const cacheKey = makeCacheKey('offers', `post:${postId}`);
        const cached = await getCache(cacheKey);
        if (cached) return res.status(200).json(new apiResponse(200, cached, 'Offers fetched successfully'));

        const offers = await Offer.find({
            postId
        })
        .populate('senderId', 'email') // only show necessary sender fields
        .sort({ createdAt: -1 }); // sort by newest first        
        
        await setCache(cacheKey, offers, CacheTTL.short);
        return res
            .status(200)
            .json(new apiResponse(200, offers, 'Offers fetched successfully'));
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const getMyOffers = asyncHandler(async (req, res) => {
    const seller = await Seller.findOne({ firebaseUID: req.user.uid });
    if (!seller) throw new apiError(404, 'You must be logged in as a seller to view your offers');

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const query = { senderId: seller._id };
    if (['pending', 'accepted', 'rejected', 'withdrawn'].includes(req.query.status)) query.status = req.query.status;

    const [offers, total] = await Promise.all([
        Offer.find(query).populate('postId', 'title description budget status image')
            .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Offer.countDocuments(query)
    ]);
    return res.status(200).json(new apiResponse(200, { offers, total, page, limit }, 'Your offers fetched successfully'));
});

export const updateMyOffer = asyncHandler(async (req, res) => {
    const seller = await Seller.findOne({ firebaseUID: req.user.uid });
    if (!seller) throw new apiError(404, 'You must be logged in as a seller to update an offer');

    const offer = await Offer.findOne({ _id: req.params.offerId, senderId: seller._id });
    if (!offer) throw new apiError(404, 'Offer not found or you are not authorized to update it');
    const post = await Post.findById(offer.postId);
    if (!post || post.status !== 'open' || offer.status !== 'pending') {
        throw new apiError(409, 'Only pending offers on open posts can be updated');
    }

    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new apiError(400, 'Offer amount must be greater than zero');
    offer.amount = amount;
    await offer.save();
    await invalidatePostCaches(offer.postId.toString());
    return res.status(200).json(new apiResponse(200, offer, 'Offer updated successfully'));
});

export const withdrawMyOffer = asyncHandler(async (req, res) => {
    const seller = await Seller.findOne({ firebaseUID: req.user.uid });
    if (!seller) throw new apiError(404, 'You must be logged in as a seller to withdraw an offer');

    const offer = await Offer.findOne({ _id: req.params.offerId, senderId: seller._id });
    if (!offer) throw new apiError(404, 'Offer not found or you are not authorized to withdraw it');
    if (offer.status !== 'pending') throw new apiError(409, 'Only pending offers can be withdrawn');

    offer.status = 'withdrawn';
    await offer.save();
    await invalidatePostCaches(offer.postId.toString());
    return res.status(200).json(new apiResponse(200, offer, 'Offer withdrawn successfully'));
});

export const acceptOffer = asyncHandler(async (req, res) => {
    const offerId = req.params.offerId;

    const offer = await Offer.findOne({
        _id: offerId,
    });
    if (!offer) throw new apiError(404, 'Offer not found');
    const postId = offer.postId;
    const post = await Post.findOne({
        _id: postId,
    });
    if (!post) throw new apiError(404, 'Post not found');

    const uid = req.user.uid;
    const buyer = await Buyer.findOne({ firebaseUID: uid  });
    if (!buyer) throw new apiError(403, 'Only buyers can accept offers');
    const buyerId = post.buyerId;

    if (buyerId.toString() !== buyer._id.toString()) {
        throw new apiError(403, 'You are not authorized to accept this offer');
    }
    if (post.status !== 'open' || offer.status !== 'pending') {
        throw new apiError(409, 'Only pending offers on open posts can be accepted');
    }

    try {
        const acceptedOffer = await Offer.updateOne(
            { _id: offerId },
            { $set: { status: 'accepted' } }
        );

        await Post.updateOne(
            { _id: postId },
            { $set: { status: 'closed' } }
        );
        await invalidatePostCaches(postId.toString());

        if (acceptedOffer) {
            return res
                .status(200)
                .json(new apiResponse(200, acceptedOffer, 'Offer accepted successfully'));
        }
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }

});

export const rejectOffer = asyncHandler(async (req, res) => {
    const offerId = req.params.offerId;

    const offer = await Offer.findOne({
        _id: offerId,
    });
    if (!offer) throw new apiError(404, 'Offer not found');
    const postId = offer.postId;
    const post = await Post.findOne({
        _id: postId,
    });
    if (!post) throw new apiError(404, 'Post not found');

    const uid = req.user.uid;
    const buyer = await Buyer.findOne({ firebaseUID: uid  });
    if (!buyer) throw new apiError(403, 'Only buyers can reject offers');
    const buyerId = post.buyerId;

    if (buyerId.toString() !== buyer._id.toString()) {
        throw new apiError(403, 'You are not authorized to reject this offer');
    }
    if (offer.status !== 'pending') throw new apiError(409, 'Only pending offers can be rejected');

    try {
        const rejectedOffer = await Offer.updateOne(
            { _id: offerId },
            { $set: { status: 'rejected' } }
        );
        await invalidatePostCaches(postId.toString());
        if (rejectedOffer) {
            return res
                .status(200)
                .json(new apiResponse(200, rejectedOffer, 'Offer rejected successfully'));
        }
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

