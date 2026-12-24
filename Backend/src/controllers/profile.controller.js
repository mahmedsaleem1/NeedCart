import apiError from '../utills/apiError.js';
import apiResponse from '../utills/apiResponse.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { Admin, Buyer, Seller } from '../models/index.js';
import { getCache, setCache, makeCacheKey, CacheTTL, invalidateUserCaches } from '../services/cache.service.js';

const editableFields = ['displayName', 'phone', 'defaultShippingAddress'];

export const getMyProfile = asyncHandler(async (req, res) => {
    const filter = { firebaseUID: req.user.uid };
    const cacheKey = makeCacheKey('profile', `uid:${req.user.uid}`);
    const cached = await getCache(cacheKey);
    if (cached) return res.status(200).json(new apiResponse(200, cached, 'Profile fetched successfully'));

    const [admin, buyer, seller] = await Promise.all([
        Admin.findOne(filter).select('email'),
        Buyer.findOne(filter).select('email displayName phone defaultShippingAddress'),
        Seller.findOne(filter).select('email displayName phone defaultShippingAddress is_verified')
    ]);

    if (admin) {
        const data = {
            role: 'admin',
            profile: { email: admin.email, displayName: '', phone: '', defaultShippingAddress: '' }
        };
        await setCache(cacheKey, data, CacheTTL.long);
        return res.status(200).json(new apiResponse(200, data, 'Profile fetched successfully'));
    }

    const profile = buyer || seller;
    if (!profile) throw new apiError(404, 'Profile not found');
    const data = {
        role: buyer ? 'buyer' : 'seller',
        profile
    };
    await setCache(cacheKey, data, CacheTTL.long);
    return res.status(200).json(new apiResponse(200, data, 'Profile fetched successfully'));
});

export const updateMyProfile = asyncHandler(async (req, res) => {
    const admin = await Admin.findOne({ firebaseUID: req.user.uid }).select('_id');
    if (admin) throw new apiError(403, 'Administrator profile fields are managed separately');

    const updates = {};
    for (const field of editableFields) {
        if (req.body[field] !== undefined) {
            if (typeof req.body[field] !== 'string') throw new apiError(400, `${field} must be a string`);
            const value = req.body[field].trim();
            const maxLength = field === 'defaultShippingAddress' ? 500 : field === 'displayName' ? 80 : 30;
            if (value.length > maxLength) throw new apiError(400, `${field} exceeds the maximum length`);
            if (field === 'phone' && value && !/^[+()\d\s.-]{6,30}$/.test(value)) {
                throw new apiError(400, 'Enter a valid phone number');
            }
            updates[field] = value;
        }
    }
    if (!Object.keys(updates).length) throw new apiError(400, 'No editable profile fields were provided');

    const filter = { firebaseUID: req.user.uid };
    const [buyer, seller] = await Promise.all([
        Buyer.findOneAndUpdate(filter, { $set: updates }, { new: true, runValidators: true })
            .select('email displayName phone defaultShippingAddress'),
        Seller.findOneAndUpdate(filter, { $set: updates }, { new: true, runValidators: true })
            .select('email displayName phone defaultShippingAddress is_verified')
    ]);
    const profile = buyer || seller;
    if (!profile) throw new apiError(404, 'Profile not found');
    await invalidateUserCaches(req.user.uid, profile._id.toString());

    return res.status(200).json(new apiResponse(200, {
        role: buyer ? 'buyer' : 'seller',
        profile
    }, 'Profile updated successfully'));
});
