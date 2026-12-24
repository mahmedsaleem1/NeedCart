import { Router } from 'express';
import {
    createOffer,
    getAllOffers,
    getMyOffers,
    updateMyOffer,
    withdrawMyOffer,
    acceptOffer,
    rejectOffer
} from '../controllers/offer.controller.js'
import { verifyFirebaseToken } from '../middlewares/verifyIdToken.middleware.js'

const router = Router();

router.route('/create/:postId').post(verifyFirebaseToken, createOffer);
router.route('/mine').get(verifyFirebaseToken, getMyOffers);
router.route('/:offerId').patch(verifyFirebaseToken, updateMyOffer).delete(verifyFirebaseToken, withdrawMyOffer);
router.route('/all/:postId').get(getAllOffers);
router.route('/accept/:offerId').post(verifyFirebaseToken, acceptOffer);
router.route('/reject/:offerId').post(verifyFirebaseToken, rejectOffer);

export default router;