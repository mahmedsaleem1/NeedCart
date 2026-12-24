// Product can be uploaded and deleted by seller
// Product can be added to cart than bought(order placed) by buyer
// product can be added or removed to wishlist by buyer
// product can be reviewed by buyer

import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Product, Seller} from '../models/index.js';
import { uploadImage } from '../utills/cloudinary.utill.js';
import fs from 'fs';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateProductCaches } from '../services/cache.service.js';

export const addProduct = asyncHandler(async (req, res) => {
// title, description, image, category, price, available Stock (Not available if zero)
    try {
        const uid = req.user.uid
        const { title, description, category, price, availableStock } = req.body;
    
        if (!title || !description || !category || !price || !availableStock) {
            throw new apiError(403, 'All fields are required'); // use throw + new
        }

        if (availableStock === 0) {
            throw new apiError(401, 'All fields are required'); // use throw + new
        }

        const seller = await Seller.findOne({firebaseUID: uid})

        if (!seller) {
            throw new apiError(404, 'You must be logged in as a seller to add a product');
        }

        if (!seller.is_verified) {
            throw new apiError(403, 'Your seller account is not verified');
        }

        // Upload image using your utility
        const imageUrl = await uploadImage(req.file.path);

        // Clean up local temp file
        fs.unlinkSync(req.file.path);      

        if (!imageUrl) {
            throw new apiError(500, 'Image upload failed');
        }

        const product = await Product.create({
            sellerId: seller._id,
            title,
            description,
            image: imageUrl,
            category,
            price,
            availableStock
        });
        await invalidateProductCaches(product._id.toString());

        return res.status(201).json(new apiResponse(201, product, 'Product added successfully'));

    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const removeProduct = asyncHandler(async (req, res) => {
    // check  if the logged in user is seller and author
    try {
        const uid = req.user.uid;
        const seller = await Seller.findOne({ firebaseUID: uid });

        if(!seller) {
            throw new apiError(404, 'You must be logged in as a seller to delete a product');
        }

        const productId = req.params.prodId;
        const product = await Product.findById(productId);
        if (!product) {
            throw new apiError(404, 'Product not found');
        }
        
        if (seller._id.toString() !== product.sellerId.toString()) {
            throw new apiError(403, 'You are not authorized to delete this product');
        }

        const deletedProduct = await Product.findByIdAndDelete(productId);
        await invalidateProductCaches(productId);

        return res.status(200).json(new apiResponse(200, deletedProduct, 'Product deleted successfully'));
        
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});

export const getMyProducts = asyncHandler(async (req, res) => {
    const seller = await Seller.findOne({ firebaseUID: req.user.uid });
    if (!seller) {
        throw new apiError(404, 'You must be logged in as a seller to view your products');
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
    const query = { sellerId: seller._id };
    const [products, total] = await Promise.all([
        Product.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Product.countDocuments(query)
    ]);

    return res.status(200).json(new apiResponse(200, { products, total, page, limit }, 'Your products fetched successfully'));
});

export const getAllProducts = asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
    const query = {};
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';

    if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.$or = [
            { title: { $regex: escapedSearch, $options: 'i' } },
            { description: { $regex: escapedSearch, $options: 'i' } }
        ];
    }

    if (category && category !== 'all') {
        const categories = ['Electronics', 'Clothing', 'Books', 'Home', 'Beauty', 'Sports', 'Toys', 'Others'];
        if (!categories.includes(category)) throw new apiError(400, 'Invalid product category');
        query.category = category;
    }
    if (req.query.inStock === 'true') query.availableStock = { $gt: 0 };
    if (req.query.inStock === 'false') query.availableStock = 0;

    const minPrice = req.query.minPrice === undefined ? undefined : Number(req.query.minPrice);
    const maxPrice = req.query.maxPrice === undefined ? undefined : Number(req.query.maxPrice);
    if (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) {
        throw new apiError(400, 'minPrice must be a non-negative number');
    }
    if (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0)) {
        throw new apiError(400, 'maxPrice must be a non-negative number');
    }
    if (minPrice !== undefined || maxPrice !== undefined) {
        query.price = {};
        if (minPrice !== undefined) query.price.$gte = minPrice;
        if (maxPrice !== undefined) query.price.$lte = maxPrice;
    }
    const cacheKey = makeCacheKey('product-list', { page, limit, ...query });
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Products fetched successfully'));

    const [products, total] = await Promise.all([
        Product.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Product.countDocuments(query)
    ]);
    const data = { products, total, page, limit };
    await setCache(cacheKey, data, CacheTTL.medium);
    return res.status(200).json(new apiResponse(200, data, 'Products fetched successfully'));
});

export const updateProduct = asyncHandler(async (req, res) => {
    const seller = await Seller.findOne({ firebaseUID: req.user.uid });
    if (!seller) {
        throw new apiError(404, 'You must be logged in as a seller to update a product');
    }
    if (!seller.is_verified) {
        throw new apiError(403, 'Your seller account is not verified');
    }

    const product = await Product.findOne({ _id: req.params.prodId, sellerId: seller._id });
    if (!product) {
        throw new apiError(404, 'Product not found or you are not authorized to update it');
    }

    const { title, description, category, price, availableStock } = req.body;
    if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) throw new apiError(400, 'Title cannot be empty');
        product.title = title.trim();
    }
    if (description !== undefined) {
        if (typeof description !== 'string' || !description.trim()) throw new apiError(400, 'Description cannot be empty');
        product.description = description.trim();
    }
    if (category !== undefined) {
        const categories = ['Electronics', 'Clothing', 'Books', 'Home', 'Beauty', 'Sports', 'Toys', 'Others'];
        if (!categories.includes(category)) throw new apiError(400, 'Invalid product category');
        product.category = category;
    }
    if (price !== undefined) {
        const parsedPrice = Number(price);
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0) throw new apiError(400, 'Price must be a non-negative number');
        product.price = parsedPrice;
    }
    if (availableStock !== undefined) {
        const parsedStock = Number(availableStock);
        if (!Number.isInteger(parsedStock) || parsedStock < 0) throw new apiError(400, 'Stock must be a non-negative integer');
        product.availableStock = parsedStock;
    }
    if (req.file?.path) {
        try {
            const imageUrl = await uploadImage(req.file.path);
            if (!imageUrl) throw new apiError(500, 'Image upload failed');
            product.image = imageUrl;
        } finally {
            if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        }
    }

    await product.save();
    await invalidateProductCaches(product._id.toString());
    return res.status(200).json(new apiResponse(200, product, 'Product updated successfully'));
});

export const getProductById = asyncHandler(async (req, res) => {
    try {
        const productId = req.params.prodId;
        const cacheKey = makeCacheKey('product', productId);
        const cached = await getCache(cacheKey);
        if (cached) return res.status(200).json(new apiResponse(200, cached, 'Product fetched successfully'));

        const product = await Product.findById(productId);

        if (!product) {
            throw new apiError(404, 'Product not found');
        }

        await setCache(cacheKey, product, CacheTTL.medium);
        return res.status(200).json(new apiResponse(200, product, 'Product fetched successfully'));
    } catch (error) {
        throw new apiError(error.statusCode, error.message);
    }
});






