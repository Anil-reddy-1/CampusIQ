const { redisClient } = require('../config/redis');
const { TooManyRequestsError } = require('../utils/error');
const logger = require('../utils/logger');

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

/** Per student: [requests, seconds]. Generous for real use; they cap what one account can cost. */
const LIMITS = {
  chat: [[20, MINUTE], [300, DAY]],
  search: [[30, MINUTE]],
  extraction: [[10, 10 * MINUTE], [60, DAY]],
  documents: [[20, 10 * MINUTE], [100, DAY]],
  generate: [[10, 10 * MINUTE], [60, DAY]],
  calendar: [[6, MINUTE]],
};

/**
 * Limit how often a student may use a costly route. Mount after requireStudent.
 * While Redis is down requests are allowed: an outage of the cache should not stop students working.
 */
function rateLimit(name) {
  return async (req, res, next) => {
    if (process.env.RATE_LIMITS === 'off' || !redisClient.isReady) return next();
    try {
      for (const [max, seconds] of LIMITS[name]) {
        const window = Math.floor(Date.now() / 1000 / seconds);
        const key = `limit:${name}:${seconds}:${req.user.id}:${window}`;
        const [count] = await redisClient.multi().incr(key).expire(key, seconds).exec();
        if (count > max) {
          res.set('Retry-After', String((window + 1) * seconds - Math.floor(Date.now() / 1000)));
          return next(new TooManyRequestsError(seconds === DAY
            ? "You've reached today's limit for this. Please try again tomorrow."
            : 'Too many requests. Please wait a little and try again.'));
        }
      }
    } catch (error) {
      logger.warn('Rate limit unavailable', { reason: error.message });
    }
    return next();
  };
}

module.exports = rateLimit;
