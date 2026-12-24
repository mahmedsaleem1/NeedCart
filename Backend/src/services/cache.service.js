import { cacheEnabled, redis } from '../config/redis.js';

const PREFIX = process.env.REDIS_PREFIX || 'needcart:v1';
const DEFAULT_TTL = 300;

export const CacheTTL = {
    short: 60,
    medium: 300,
    long: 900,
    dashboard: 120
};

const normalize = (value) => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((normalized, key) => {
            normalized[key] = normalize(value[key]);
            return normalized;
        }, {});
    }
    return value;
};

export const makeCacheKey = (namespace, identifier = '') => {
    const suffix = typeof identifier === 'object'
        ? JSON.stringify(normalize(identifier))
        : String(identifier);
    return `${PREFIX}:${namespace}:${suffix}`;
};

export const getCache = async (key) => {
    if (!cacheEnabled || !redis) return null;
    try {
        const cached = await redis.get(key);
        return cached ? JSON.parse(cached) : null;
    } catch (error) {
        console.warn(`Redis read failed for ${key}:`, error.message);
        return null;
    }
};

export const setCache = async (key, value, ttl = DEFAULT_TTL) => {
    if (!cacheEnabled || !redis) return;
    try {
        await redis.set(key, JSON.stringify(value), 'EX', ttl);
    } catch (error) {
        console.warn(`Redis write failed for ${key}:`, error.message);
    }
};

export const deleteCache = async (...keys) => {
    if (!cacheEnabled || !redis || !keys.length) return;
    try {
        await redis.del(...keys);
    } catch (error) {
        console.warn('Redis invalidation failed:', error.message);
    }
};

export const deleteCachePattern = async (pattern) => {
    if (!cacheEnabled || !redis) return;
    try {
        let cursor = '0';
        do {
            const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
            cursor = nextCursor;
            if (keys.length) await redis.del(...keys);
        } while (cursor !== '0');
    } catch (error) {
        console.warn(`Redis pattern invalidation failed for ${pattern}:`, error.message);
    }
};

export const invalidateProductCaches = async (productId) => {
    await Promise.all([
        productId ? deleteCache(makeCacheKey('product', productId)) : Promise.resolve(),
        deleteCachePattern(`${PREFIX}:product-list:*`),
        deleteCachePattern(`${PREFIX}:cart:buyer:*`)
    ]);
};

export const invalidatePostCaches = async (postId) => {
    await Promise.all([
        postId ? deleteCache(makeCacheKey('post', postId)) : Promise.resolve(),
        deleteCachePattern(`${PREFIX}:post-list:*`),
        deleteCachePattern(`${PREFIX}:buyer-dashboard:*`)
    ]);
};

export const invalidateUserCaches = async (uid, buyerId) => {
    await Promise.all([
        uid ? deleteCache(makeCacheKey('profile', `uid:${uid}`)) : Promise.resolve(),
        buyerId ? deleteCache(
            makeCacheKey('cart', `buyer:${buyerId}`),
            makeCacheKey('wishlist', `buyer:${buyerId}`),
            makeCacheKey('buyer-dashboard', `buyer:${buyerId}:stats`),
            makeCacheKey('buyer-dashboard', `buyer:${buyerId}:orders`),
            makeCacheKey('buyer-dashboard', `buyer:${buyerId}:posts`)
        ) : Promise.resolve(),
        deleteCachePattern(`${PREFIX}:support:*`)
    ]);
};

export const invalidateSupportCaches = async () => {
    await deleteCachePattern(`${PREFIX}:support:*`);
};
