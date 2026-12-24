import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Product, Wishlist} from '../models/index.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateUserCaches } from '../services/cache.service.js';

export const addToWishlist = asyncHandler(async (req, res) => {
    // only buyer can add
    try {
        const uid = req.user.uid;

        const buyer = await Buyer.findOne({ firebaseUID: uid });

        if (!buyer) {
            throw new apiError(404, 'You must be logged in as a buyer to add to wishlist');
        }

        const productId = req.params.prodId;
        const product = await Product.findById(productId);

        if (!product) {
            throw new apiError(404, 'Product not found');
        }

        // Check if product is already in wishlist
        const existingItem = await Wishlist.findOne({
            buyerId: buyer._id,
            productId
        });

        if (existingItem) {
            throw new apiError(400, 'Product is already in your wishlist');
        }

        const wishlistItem = await Wishlist.create({
            buyerId: buyer._id,
            productId
        });
        await invalidateUserCaches(uid, buyer._id.toString());

        return res.status(201).json(new apiResponse(200, wishlistItem, 'Product added to wishlist'));

    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const removeFromWishlist = asyncHandler(async (req, res) => {
    try {
        const uid = req.user.uid;
        const buyer = await Buyer.findOne({ firebaseUID: uid });
        if (!buyer) {
            throw new apiError(404, 'You must be logged in as a buyer to remove from wishlist');
        }

        const productId = req.params.prodId;

        // Use deleteMany to remove all duplicate entries
        const result = await Wishlist.deleteMany({
            buyerId: buyer._id,
            productId
        });

        if (!result || result.deletedCount === 0) {
            throw new apiError(404, 'Wishlist item not found');
        }
        await invalidateUserCaches(uid, buyer._id.toString());
        
        return res.status(200).json(new apiResponse(200, result, `Removed ${result.deletedCount} item(s) from wishlist`));
        
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const wishlistOfLoggedInBuyer = asyncHandler(async (req, res) => {
    try {
        const uid = req.user.uid;
        const buyer = await Buyer.findOne({ firebaseUID: uid });
        if (!buyer) {
            throw new apiError(402, "You must be Logged in as a Buyer to See Wishlist")
        }
        const cacheKey = makeCacheKey('wishlist', `buyer:${buyer._id}`);
        const cached = await getCache(cacheKey);
        if (cached) return res.status(200).json(new apiResponse(200, cached, "Wishlist fetched successfully"));

        const wishlist = await Wishlist.find({ buyerId: buyer._id })
            .populate('productId')
            .sort({ createdAt: -1 });

        const uniqueWishlist = [];
        const seenProductIds = new Set();
        for (const item of wishlist) {
            if (!item.productId) continue;
            const productId = item.productId._id.toString();
            if (seenProductIds.has(productId)) continue;
            seenProductIds.add(productId);
            uniqueWishlist.push(item);
        }

        await setCache(cacheKey, uniqueWishlist, CacheTTL.medium);
        return res.status(200).json(new apiResponse(200, uniqueWishlist, "Wishlist fetched successfully"));
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});