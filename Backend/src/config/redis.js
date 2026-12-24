import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

export const cacheEnabled = process.env.CACHE_ENABLED !== 'false' && Boolean(process.env.REDIS_URL);

export const redis = cacheEnabled
    ? new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        retryStrategy(times) {
            if (times > 10) return null;
            return Math.min(times * 100, 2000);
        }
    })
    : null;

if (redis) {
    redis.on('connect', () => console.log('Redis connected'));
    redis.on('error', (error) => console.warn('Redis unavailable:', error.message));
}

export const closeRedis = async () => {
    if (redis?.status === 'ready' || redis?.status === 'connecting') {
        await redis.quit();
    }
};
