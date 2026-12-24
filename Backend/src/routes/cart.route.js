import { Router } from 'express';
import {
    addCartItem,
    checkoutCart,
    clearCart,
    getCart,
    getCheckoutStatus,
    removeCartItem,
    updateCartItem
} from '../controllers/cart.controller.js';
import { verifyFirebaseToken } from '../middlewares/verifyIdToken.middleware.js';

const router = Router();

router.use(verifyFirebaseToken);
router.get('/', getCart);
router.post('/items/:productId', addCartItem);
router.patch('/items/:productId', updateCartItem);
router.delete('/items/:productId', removeCartItem);
router.delete('/', clearCart);
router.post('/checkout', checkoutCart);
router.get('/checkouts/:checkoutId', getCheckoutStatus);

export default router;
