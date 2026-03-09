const { doubleCsrf } = require('csrf-csrf');

const { generateToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => process.env.CSRF_SECRET || 'change-me',
  cookieName: 'csrf_token',
  cookieOptions: {
    httpOnly: false, // Frontend needs to read it
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
  },
  getTokenFromRequest: (req) => req.headers['x-csrftoken'],
});

// CSRF middleware that skips safe methods and API key auth
const csrfMiddleware = (req, res, next) => {
  // Skip CSRF for safe methods
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  // Skip CSRF if authenticated via API key
  if (req.apiKeyAuth) {
    return next();
  }
  // Skip for specific public routes
  if (req.path === '/api/v1/auth/login' || req.path === '/api/v1/auth/logout') {
    return next();
  }
  return doubleCsrfProtection(req, res, next);
};

module.exports = { csrfMiddleware, generateCsrfToken: generateToken };
