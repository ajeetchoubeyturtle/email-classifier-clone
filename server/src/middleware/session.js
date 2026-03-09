const session = require('express-session');
const RedisStore = require('connect-redis').default;
const { getRedis } = require('../config/redis');

// Use a memory store placeholder initially; replaced with Redis once connected.
const MemoryStore = session.MemoryStore;

const sessionMiddleware = session({
  store: new MemoryStore(),
  name: 'libredesk_session',
  secret: process.env.SESSION_SECRET || 'change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    maxAge: parseInt(process.env.SESSION_MAX_AGE || '32400000'), // 9 hours
  },
});

// Re-initialize store with Redis connection after Redis is ready
function reinitSessionStore() {
  const redis = getRedis();
  sessionMiddleware.store = new RedisStore({
    client: redis,
    prefix: 'libredesk:sess:',
  });
}

module.exports = { sessionMiddleware, reinitSessionStore };
