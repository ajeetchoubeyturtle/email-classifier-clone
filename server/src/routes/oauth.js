/**
 * OAuth Routes for Email Inbox
 *
 * Handles OAuth 2.0 flow for Microsoft and Google email integration:
 * - GET  /api/v1/oauth/authorize     – Get authorization URL
 * - POST /api/v1/oauth/callback      – Exchange code for tokens
 * - POST /api/v1/oauth/refresh/:id   – Force refresh tokens for an inbox
 * - POST /api/v1/oauth/graph/connect – Validate Microsoft Graph credentials
 */
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../database/connection');
const oauthService = require('../services/oauthService');
const { validateGraphCredentials } = require('../services/graphEmailService');
const { perm } = require('../middleware/auth');
const { success, error } = require('../utils/envelope');
const { encrypt, decrypt } = require('../utils/crypto');
const logger = require('../config/logger');

const router = express.Router();

// ─── Get OAuth Authorization URL ────────────────────────
// GET /api/v1/oauth/authorize
router.get('/authorize', perm('inboxes:write'), async (req, res) => {
  try {
    const { provider, client_id, redirect_uri, tenant_id } = req.query;

    if (!provider || !client_id || !redirect_uri) {
      return error(res, 'provider, client_id, and redirect_uri are required', 400);
    }

    if (!['microsoft', 'google'].includes(provider)) {
      return error(res, 'Provider must be "microsoft" or "google"', 400);
    }

    // Generate CSRF state token
    const state = crypto.randomBytes(32).toString('hex');

    // Store state in session for validation on callback
    req.session.oauthState = state;
    req.session.oauthProvider = provider;

    const url = oauthService.buildAuthorizationURL(
      provider,
      client_id,
      redirect_uri,
      state,
      tenant_id
    );

    return success(res, { url, state });
  } catch (err) {
    logger.error('OAuth authorize error:', err);
    return error(res, 'Failed to generate authorization URL', 500);
  }
});

// ─── OAuth Callback (exchange code for tokens) ──────────
// POST /api/v1/oauth/callback
router.post('/callback', perm('inboxes:write'), async (req, res) => {
  try {
    const { provider, code, redirect_uri, client_id, client_secret, tenant_id, state, inbox_id } = req.body;

    if (!provider || !code || !redirect_uri || !client_id || !client_secret) {
      return error(res, 'provider, code, redirect_uri, client_id, and client_secret are required', 400);
    }

    // Validate state if present
    if (state && req.session.oauthState && state !== req.session.oauthState) {
      return error(res, 'Invalid OAuth state', 400);
    }

    const tokens = await oauthService.exchangeCodeForToken(provider, {
      clientId: client_id,
      clientSecret: client_secret,
      code,
      redirectUri: redirect_uri,
      tenantId: tenant_id,
    });

    // If inbox_id is provided, update the inbox config with tokens
    if (inbox_id) {
      const db = getDB();
      const inbox = await db('inboxes').where({ id: inbox_id }).first();
      if (inbox) {
        const config = typeof inbox.config === 'string' ? JSON.parse(inbox.config) : (inbox.config || {});
        config.oauth = {
          provider,
          access_token: encrypt(tokens.access_token),
          refresh_token: encrypt(tokens.refresh_token),
          expires_at: tokens.expires_at,
          client_id,
          client_secret: encrypt(client_secret),
          tenant_id: tenant_id || '',
        };

        await db('inboxes').where({ id: inbox_id }).update({
          auth_type: 'oauth2',
          config: JSON.stringify(config),
          updated_at: new Date(),
        });
      }
    }

    // Clean up session state
    delete req.session.oauthState;
    delete req.session.oauthProvider;

    return success(res, {
      access_token: '••••••••',
      refresh_token: '••••••••',
      expires_at: tokens.expires_at,
      provider,
    });
  } catch (err) {
    logger.error('OAuth callback error:', err);
    return error(res, `OAuth token exchange failed: ${err.message}`, 500);
  }
});

// ─── Force token refresh for an inbox ───────────────────
// POST /api/v1/oauth/refresh/:id
router.post('/refresh/:id', perm('inboxes:write'), async (req, res) => {
  try {
    const db = getDB();
    const inbox = await db('inboxes').where({ id: req.params.id }).first();
    if (!inbox) return error(res, 'Inbox not found', 404);

    const config = typeof inbox.config === 'string' ? JSON.parse(inbox.config) : (inbox.config || {});
    if (!config.oauth || !config.oauth.refresh_token) {
      return error(res, 'Inbox does not have OAuth configured', 400);
    }

    const tokens = await oauthService.refreshToken(config.oauth.provider, {
      clientId: config.oauth.client_id,
      clientSecret: decrypt(config.oauth.client_secret),
      refreshToken: decrypt(config.oauth.refresh_token),
      tenantId: config.oauth.tenant_id,
    });

    // Update inbox config with new tokens
    config.oauth.access_token = encrypt(tokens.access_token);
    config.oauth.refresh_token = encrypt(tokens.refresh_token);
    config.oauth.expires_at = tokens.expires_at;

    await db('inboxes').where({ id: req.params.id }).update({
      config: JSON.stringify(config),
      updated_at: new Date(),
    });

    return success(res, {
      message: 'Token refreshed successfully',
      expires_at: tokens.expires_at,
    });
  } catch (err) {
    logger.error('OAuth refresh error:', err);
    return error(res, `Token refresh failed: ${err.message}`, 500);
  }
});

// ─── Validate Microsoft Graph credentials ───────────────
// POST /api/v1/oauth/graph/connect
router.post('/graph/connect', perm('inboxes:write'), async (req, res) => {
  try {
    const { client_id, client_secret, tenant_id } = req.body;

    if (!client_id || !client_secret || !tenant_id) {
      return error(res, 'client_id, client_secret, and tenant_id are required', 400);
    }

    const result = await validateGraphCredentials(client_id, client_secret, tenant_id);

    if (result.valid) {
      return success(res, { valid: true, message: 'Credentials verified successfully' });
    } else {
      return error(res, `Invalid credentials: ${result.error}`, 400);
    }
  } catch (err) {
    logger.error('Graph connect error:', err);
    return error(res, 'Failed to validate Graph credentials', 500);
  }
});

module.exports = router;
