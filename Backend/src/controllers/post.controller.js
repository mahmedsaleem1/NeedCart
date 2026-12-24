// Buyer can create post
// Seller and other buyers can view all posts
// Post can have like, comment and send an Offer function
// Post can have title, description, price, images
// Offer is sent by seller
// Offer can be accepted or rejected by the buyer

import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Buyer, Post } from '../models/index.js';
import { uploadImage } from '../utills/cloudinary.utill.js';
import fs from 'fs';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidatePostCaches } from '../services/cache.service.js';

export const createPost = asyncHandler(async (req, res) => {
  const { title, description, budget } = req.body;
  const uid = req.user.uid;
  
  const buyer = await Buyer.findOne({ firebaseUID: uid });
  if (!buyer) throw new apiError(404, 'You must be logged in as a buyer to create a post');

  if (!title?.trim() || !description?.trim() || budget === undefined || budget === '' || !req.file) {
    throw new apiError(400, 'All fields are required');
  }
  const parsedBudget = Number(budget);
  if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
    throw new apiError(400, 'Budget must be a non-negative number');
  }

  try {
    // Upload image using your utility
    const imageUrl = await uploadImage(req.file.path);

    // Clean up local temp file
    fs.unlinkSync(req.file.path);

    // Create post
    const newPost = await Post.create({
      buyerId: buyer._id,
      title: title.trim(),
      description: description.trim(),
      budget: parsedBudget,
      image: imageUrl,
    });
    await invalidatePostCaches(newPost._id.toString());

    return res
      .status(200)
      .json(new apiResponse(200, newPost, 'Post created successfully'));
  } catch (error) {
    throw new apiError(error.statusCode, error.message );
  }
});

export const updatePost = asyncHandler(async (req, res) => {
  const buyer = await Buyer.findOne({ firebaseUID: req.user.uid });
  if (!buyer) throw new apiError(404, 'You must be logged in as a buyer to update a post');

  const post = await Post.findOne({ _id: req.params.postId, buyerId: buyer._id });
  if (!post) throw new apiError(404, 'Post not found or you are not authorized to update it');
  if (post.status !== 'open') throw new apiError(409, 'Only open posts can be edited');

  const { title, description, budget } = req.body;
  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) throw new apiError(400, 'Title cannot be empty');
    post.title = title.trim();
  }
  if (description !== undefined) {
    if (typeof description !== 'string' || !description.trim()) throw new apiError(400, 'Description cannot be empty');
    post.description = description.trim();
  }
  if (budget !== undefined) {
    const parsedBudget = Number(budget);
    if (!Number.isFinite(parsedBudget) || parsedBudget < 0) throw new apiError(400, 'Budget must be a non-negative number');
    post.budget = parsedBudget;
  }
  if (req.file?.path) {
    try {
      const imageUrl = await uploadImage(req.file.path);
      if (!imageUrl) throw new apiError(500, 'Image upload failed');
      post.image = imageUrl;
    } finally {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    }
  }

  await post.save();
  await invalidatePostCaches(post._id.toString());
  return res.status(200).json(new apiResponse(200, post, 'Post updated successfully'));
});

export const getPostById = asyncHandler(async (req, res) => {
  const postId = req.params.postId;
  try {
    const cacheKey = makeCacheKey('post', postId);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Post fetched successfully'));

    const post = await Post.findById(postId)
      .populate('buyerId', 'email firebaseUID') // include firebaseUID for ownership checks
      .select('-__v'); // exclude version key 
    if (!post) {
      throw new apiError(404, 'Post not found');
    }
    await setCache(cacheKey, post, CacheTTL.medium);
    return res.status(200).json(new apiResponse(200, post, 'Post fetched successfully'));
  } catch (error) {
    throw new apiError(error.statusCode, error.message);
  }
});

export const getAllPosts = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const query = {};
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [
      { title: { $regex: escapedSearch, $options: 'i' } },
      { description: { $regex: escapedSearch, $options: 'i' } }
    ];
  }
  if (req.query.status === 'open' || req.query.status === 'closed') query.status = req.query.status;

  const minBudget = req.query.minBudget === undefined ? undefined : Number(req.query.minBudget);
  const maxBudget = req.query.maxBudget === undefined ? undefined : Number(req.query.maxBudget);
  if (minBudget !== undefined && (!Number.isFinite(minBudget) || minBudget < 0)) throw new apiError(400, 'minBudget must be non-negative');
  if (maxBudget !== undefined && (!Number.isFinite(maxBudget) || maxBudget < 0)) throw new apiError(400, 'maxBudget must be non-negative');
  if (minBudget !== undefined || maxBudget !== undefined) {
    query.budget = {};
    if (minBudget !== undefined) query.budget.$gte = minBudget;
    if (maxBudget !== undefined) query.budget.$lte = maxBudget;
  }

  try {
    const cacheKey = makeCacheKey('post-list', { page, limit, search, status: req.query.status, minBudget, maxBudget });
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Posts fetched successfully'));

    // Fetch posts with pagination and populate buyer info
    const [posts, totalPosts] = await Promise.all([Post.find(query)
      .populate('buyerId', 'email firebaseUID') // include firebaseUID for ownership checks
      .select('-__v') // exclude version key
      .sort({ createdAt: -1 }) // newest first
      .skip((page - 1) * limit)
      .limit(limit), Post.countDocuments(query)]);

    const data = {
        total: totalPosts,
        page,
        limit,
        posts,
    };
    await setCache(cacheKey, data, CacheTTL.medium);
    return res.status(200).json(new apiResponse(200, data, 'Posts fetched successfully'));
  } catch (error) {
    throw new apiError(error.statusCode, error.message);
  }
});