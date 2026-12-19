import Redis from 'ioredis';
import { config } from './config.js';
import { logger } from './logger.js';
import { cacheRequests } from './metrics.js';

export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 2,
  connectTimeout: 3_000,
});

let lastErrorLog = 0;
redis.on('error', (err) => {
  // Avoid flooding the log while Redis is down
  if (Date.now() - lastErrorLog > 10_000) {
    lastErrorLog = Date.now();
    logger.warn('Redis connection error', { err: err.message });
  }
});

/**
 * Cache-aside helper. Returns { value, cached }.
 * If Redis is unavailable the producer is called directly, so the API keeps working.
 */
export async function cached(key, ttlSeconds, producer) {
  try {
    const hit = await redis.get(key);
    if (hit) {
      cacheRequests.inc({ result: 'hit' });
      return { value: JSON.parse(hit), cached: true };
    }
  } catch (err) {
    logger.warn('Cache read failed', { key, err: err.message });
  }
  cacheRequests.inc({ result: 'miss' });
  const value = await producer();
  redis.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => {});
  return { value, cached: false };
}

export async function invalidate(...keys) {
  try {
    await redis.del(...keys);
  } catch {
    /* cache will expire on its own */
  }
}

export const CACHE_KEYS = {
  dashboard: 'cache:dashboard:stats',
};
