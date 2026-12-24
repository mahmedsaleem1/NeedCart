import { Router } from 'express';
import { getMyProfile, updateMyProfile } from '../controllers/profile.controller.js';
import { verifyFirebaseToken } from '../middlewares/verifyIdToken.middleware.js';

const router = Router();

router.use(verifyFirebaseToken);
router.get('/me', getMyProfile);
router.patch('/me', updateMyProfile);

export default router;
