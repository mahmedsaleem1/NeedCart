import { Router } from 'express';
import {
    addProduct,
    removeProduct,
    updateProduct,
    getMyProducts,
    getAllProducts,
    getProductById
} from '../controllers/product.controller.js'
import upload from '../middlewares/multer.middleware.js';
import { verifyFirebaseToken } from '../middlewares/verifyIdToken.middleware.js'
import { publicPageCacheHeaders } from '../middlewares/pageCacheHeaders.middleware.js';

const router = Router();

router.route('/add').post(verifyFirebaseToken,  upload.single('image'), addProduct);
router.route('/remove/:prodId').post(verifyFirebaseToken, removeProduct);
router.route('/mine').get(verifyFirebaseToken, getMyProducts);
router.route('/:prodId').patch(verifyFirebaseToken, upload.single('image'), updateProduct);
router.route('/all').get(publicPageCacheHeaders, getAllProducts);
router.route('/getOne/:prodId').get(publicPageCacheHeaders, getProductById);

export default router;