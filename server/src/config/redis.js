const Redis = require('ioredis');
const logger = require('./logger');

let redis = null;

function initRedis() {
  return new Promise((resolve, reject) => {
    redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: null,
      retryStrategy: (times) => {
        if (times > 10) return null;
        return Math.min(times * 200, 5000);
      },
    });

    redis.on('connect', () => {
      logger.info('Redis connected');
      resolve(redis);
    });

    redis.on('error', (err) => {
      logger.error('Redis error:', err.message);
      if (!redis.status || redis.status === 'connecting') {
        reject(err);
      }
    });
  });
}

function getRedis() {
  if (!redis) {
    throw new Error('Redis not initialized. Call initRedis() first.');
  }
  return redis;
}

module.exports = { initRedis, getRedis };
