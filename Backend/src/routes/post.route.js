import { Router } from 'express';
import {
    createPost,
    updatePost,
    getAllPosts,
    getPostById
} from '../controllers/post.controller.js'
import upload from '../middlewares/multer.middleware.js';
import { verifyFirebaseToken } from '../middlewares/verifyIdToken.middleware.js'
import { publicPageCacheHeaders } from '../middlewares/pageCacheHeaders.middleware.js';

const router = Router();

router.route('/create').post(verifyFirebaseToken, upload.single('image'), createPost);
router.route('/update/:postId').patch(verifyFirebaseToken, upload.single('image'), updatePost);
router.route('/get/:postId').get(publicPageCacheHeaders, getPostById);
router.route('/all').get(publicPageCacheHeaders, getAllPosts);

export default router;