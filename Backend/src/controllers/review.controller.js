import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Product, Seller, Review, Order, Transaction } from '../models/index.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateProductCaches } from '../services/cache.service.js';

// Buyer can create review for a product purchased

export const createReview = asyncHandler(async (req, res) => {
    // user must be logged in as a buyer
    // product must be 'delived' to the buyer (order)
    try {        
        const uid = req.user.uid;
        const productId = req.params.prodId;
        const {rating, comment} = req.body

        if (!rating || !comment) {
            throw new apiError(405, "All Fields are required")
        }

        const buyer = await Buyer.findOne({firebaseUID: uid})

        if(!buyer) {
            throw new apiError(401, "You must be Logged in as a Buyer to continue")
        }
        
        
        const product = await Product.findById(productId)
        console.log("Product", product);

        const transaction = await Transaction.findOne({
            buyerId: buyer._id,
            productId: product._id
        })
        console.log("transaction", transaction);
        

        if (!transaction) {
            throw new apiError(401, "You have not purchased this product")
        }

        const order = await Order.findOne({
            buyerId: buyer._id,
            productId: product._id,
            transactionId: transaction._id
        })
        console.log("order", order);
        

        if (!order) {
            throw new apiError(402, "Order not found for this product")
        }

        if(order.status !== 'delivered') {
            throw new apiError(401, "You can only review a product that has been delivered")
        }

        const review = await Review.create({
            buyerId: buyer._id,
            productId: product._id,
            rating, 
            comment
        })
        await review.populate('buyerId', 'firebaseUID displayName');
        await invalidateProductCaches(productId);

        return res.status(201).json(new apiResponse(201, review, "Review added Successfully"))


    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const deleteReview = asyncHandler(async (req, res) => {
    // logged in user must be the author of review
    try {
        const revId = req.params.revId

        const uid = req.user.uid
        const buyer = await Buyer.findOne({firebaseUID: uid})

        if(!buyer) {
            throw new apiError(401, "You must be Logged in as a Buyer to continue")
        }

        const review = await Review.findById(revId)

        if (!review) {
            throw new apiError(404, "Review not found")
        }

        if (buyer._id.toString() != review.buyerId.toString()){
            throw new apiError(401, "You must be the author of the review inorder to delete")
        }

        const deletedReview = await Review.findByIdAndDelete(review._id)
        await invalidateProductCaches(review.productId.toString());

        return res.status(200).json(new apiResponse(200, deletedReview, "Review deleted Successfully"))

    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const updateReview = asyncHandler(async (req, res) => {
    const uid = req.user.uid;
    const buyer = await Buyer.findOne({ firebaseUID: uid });
    if (!buyer) throw new apiError(401, 'You must be logged in as a buyer to update a review');

    const review = await Review.findOne({ _id: req.params.revId, buyerId: buyer._id });
    if (!review) throw new apiError(404, 'Review not found or you are not authorized to update it');

    const order = await Order.findOne({
        buyerId: buyer._id,
        productId: review.productId,
        status: 'delivered'
    });
    if (!order) throw new apiError(403, 'A delivered order is required to update this review');

    const { rating, comment } = req.body;
    if (rating !== undefined) {
        const parsedRating = Number(rating);
        if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            throw new apiError(400, 'Rating must be an integer from 1 to 5');
        }
        review.rating = parsedRating;
    }
    if (comment !== undefined) {
        if (typeof comment !== 'string' || comment.trim().length > 2000) {
            throw new apiError(400, 'Comment must be a string of 2000 characters or fewer');
        }
        review.comment = comment.trim();
    }
    if (rating === undefined && comment === undefined) {
        throw new apiError(400, 'At least one review field must be provided');
    }

    await review.save();
    await invalidateProductCaches(review.productId.toString());
    return res.status(200).json(new apiResponse(200, review, 'Review updated successfully'));
});

export const getReviewsForProduct = asyncHandler(async (req, res) => {
    try {
        const prodId = req.params.prodId

        const product = await Product.findById(prodId)

        if (!product)
            throw new apiError(404, "The product you are looking for does not exists")
        const cacheKey = makeCacheKey('reviews', `product:${prodId}`);
        const cached = await getCache(cacheKey);
        if (cached) return res.status(200).json(new apiResponse(200, cached, "Reviews fetched Successfully"));

        const reviews = await Review.find({productId: product._id})
            .populate('productId', 'title')
            .populate('buyerId', 'firebaseUID displayName')

        if (!reviews || reviews.length === 0)
            throw new apiError(404, "This product have no reviews")

        await setCache(cacheKey, reviews, CacheTTL.medium);
        return res.status(200).json(new apiResponse(200, reviews, "Reviews fetched Successfully"))


    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

