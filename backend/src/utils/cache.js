const { createHash } = require('crypto');
const { redisClient } = require('../config/redis');
const logger = require('./logger');

/**
 * Per-student cache. Keys include a version number, so bumping the version
 * invalidates everything cached for that student. Redis being down is a miss.
 */
async function attempt(fn) {
  if (!redisClient.isReady) return null;
  try {
    return await fn();
  } catch (error) {
    logger.warn('Cache unavailable', { reason: error.message });
    return null;
  }
}

const versionKey = (userId) => `user:${userId}:version`;

/** Build the key before doing the work, so data that changes meanwhile isn't cached as current. */
function cacheKey(userId, namespace, parts) {
  return attempt(async () => {
    const version = (await redisClient.get(versionKey(userId))) || '0';
    const hash = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
    return `user:${userId}:${version}:${namespace}:${hash}`;
  });
}

async function getCached(key) {
  const value = key && (await attempt(() => redisClient.get(key)));
  return value ? JSON.parse(value) : null;
}

async function setCached(key, value, ttlSeconds) {
  if (key) await attempt(() => redisClient.set(key, JSON.stringify(value), { EX: ttlSeconds }));
}

function invalidateUser(userId) {
  return attempt(() => redisClient.incr(versionKey(userId)));
}

module.exports = { cacheKey, getCached, setCached, invalidateUser };
