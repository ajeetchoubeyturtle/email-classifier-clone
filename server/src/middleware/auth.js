const { getDB } = require('../database/connection');
const { verify } = require('@node-rs/bcrypt');
const logger = require('../config/logger');

/**
 * Authentication middleware — requires a valid session or API key
 */
function auth(req, res, next) {
  // Check session
  if (req.session && req.session.userId) {
    return next();
  }

  // Check API key auth
  const authHeader = req.headers.authorization;
  if (authHeader) {
    return authenticateApiKey(authHeader, req, res, next);
  }

  return res.status(401).json({ error: 'Authentication required' });
}

/**
 * Optional auth — sets user context if authenticated, but doesn't block
 */
function tryAuth(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  const authHeader = req.headers.authorization;
  if (authHeader) {
    return authenticateApiKey(authHeader, req, res, next);
  }
  return next();
}

/**
 * API Key authentication
 */
async function authenticateApiKey(authHeader, req, res, next) {
  try {
    let apiKey, apiSecret;

    if (authHeader.startsWith('Basic ')) {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString();
      [apiKey, apiSecret] = decoded.split(':');
    } else if (authHeader.startsWith('Token ')) {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString();
      [apiKey, apiSecret] = decoded.split(':');
    } else {
      return res.status(401).json({ error: 'Invalid authorization header format' });
    }

    if (!apiKey || !apiSecret) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const db = getDB();
    const user = await db('users')
      .where({ api_key: apiKey, user_type: 'agent', is_active: true })
      .first();

    if (!user || !user.api_secret_hash) {
      return res.status(401).json({ error: 'Invalid API key' });
    }

    const isValid = await verify(apiSecret, user.api_secret_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid API secret' });
    }

    // Update last used
    await db('users').where({ id: user.id }).update({ api_key_last_used_at: new Date() });

    // Set user context
    req.session = req.session || {};
    req.session.userId = user.id;
    req.session.email = user.email;
    req.session.firstName = user.first_name;
    req.session.lastName = user.last_name;
    req.apiKeyAuth = true;

    return next();
  } catch (err) {
    logger.error('API key auth error:', err);
    return res.status(401).json({ error: 'Authentication failed' });
  }
}

/**
 * Permission middleware using Casbin-style check
 */
function perm(...requiredPermissions) {
  return async (req, res, next) => {
    try {
      const db = getDB();
      const userId = req.session.userId;

      // Get user's permissions via roles
      const roles = await db('user_roles')
        .join('roles', 'roles.id', 'user_roles.role_id')
        .where('user_roles.user_id', userId)
        .select('roles.permissions');

      const userPermissions = new Set();
      roles.forEach(role => {
        if (role.permissions) {
          role.permissions.forEach(p => userPermissions.add(p));
        }
      });

      // Check if user has all required permissions
      const hasAll = requiredPermissions.every(p => userPermissions.has(p));
      if (!hasAll) {
        return res.status(403).json({ error: 'Insufficient permissions' });
      }

      // Attach permissions to request for downstream use
      req.userPermissions = userPermissions;
      return next();
    } catch (err) {
      logger.error('Permission check error:', err);
      return res.status(500).json({ error: 'Permission check failed' });
    }
  };
}

/**
 * Middleware to load current user data into req.currentUser
 */
async function loadUser(req, res, next) {
  try {
    if (!req.session || !req.session.userId) return next();

    const db = getDB();
    const user = await db('users')
      .where({ id: req.session.userId })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'user_type',
              'avatar_url', 'availability_status', 'is_active')
      .first();

    if (!user || !user.is_active) {
      req.session.destroy();
      return res.status(401).json({ error: 'Account deactivated' });
    }

    req.currentUser = user;
    return next();
  } catch (err) {
    logger.error('Load user error:', err);
    return next();
  }
}

module.exports = { auth, tryAuth, perm, loadUser };
