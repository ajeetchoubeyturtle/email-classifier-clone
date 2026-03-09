const express = require('express');
const { z } = require('zod');
const { Issuer, generators } = require('openid-client');
const { getDB } = require('../database/connection');
const { getRedis } = require('../config/redis');
const { success, error } = require('../utils/envelope');
const { perm } = require('../middleware/auth');
const { encrypt, decrypt } = require('../utils/crypto');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/oidc — list providers (admin)
router.get('/', perm('oidc:read'), async (req, res) => {
  try {
    const db = getDB();
    const providers = await db('oidc').select('id', 'name', 'provider_url', 'is_active', 'created_at');
    return success(res, providers);
  } catch (err) {
    return error(res, 'Failed to list providers', 500);
  }
});

// POST /api/v1/oidc — create provider
router.post('/', perm('oidc:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      provider_url: z.string().url(),
      client_id: z.string().min(1),
      client_secret: z.string().min(1),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [provider] = await db('oidc').insert({
      name: data.name,
      provider_url: data.provider_url,
      client_id: data.client_id,
      client_secret: encrypt(data.client_secret),
    }).returning('*');

    return success(res, { id: provider.id, name: provider.name });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create OIDC provider error:', err);
    return error(res, 'Failed to create provider', 500);
  }
});

// PUT /api/v1/oidc/:id
router.put('/:id', perm('oidc:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.provider_url) updates.provider_url = req.body.provider_url;
    if (req.body.client_id) updates.client_id = req.body.client_id;
    if (req.body.client_secret) updates.client_secret = encrypt(req.body.client_secret);
    if (req.body.is_active !== undefined) updates.is_active = req.body.is_active;
    updates.updated_at = new Date();
    await db('oidc').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Provider updated' });
  } catch (err) {
    return error(res, 'Failed to update provider', 500);
  }
});

// DELETE /api/v1/oidc/:id
router.delete('/:id', perm('oidc:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('oidc').where({ id: req.params.id }).delete();
    return success(res, { message: 'Provider deleted' });
  } catch (err) {
    return error(res, 'Failed to delete provider', 500);
  }
});

// GET /api/v1/oidc/:id/login — initiate OIDC login
router.get('/:id/login', async (req, res) => {
  try {
    const db = getDB();
    const provider = await db('oidc').where({ id: req.params.id, is_active: true }).first();
    if (!provider) return error(res, 'Provider not found', 404);

    const issuer = await Issuer.discover(provider.provider_url);
    const client = new issuer.Client({
      client_id: provider.client_id,
      client_secret: decrypt(provider.client_secret),
      redirect_uris: [`${process.env.SERVER_URL}/api/v1/oidc/${provider.id}/callback`],
      response_types: ['code'],
    });

    const state = generators.state();
    const nonce = generators.nonce();

    // Store state in Redis
    const redis = getRedis();
    await redis.set(`oidc:state:${state}`, JSON.stringify({ nonce, providerId: provider.id }), 'EX', 600);

    const authUrl = client.authorizationUrl({
      scope: 'openid email profile',
      state,
      nonce,
    });

    return res.redirect(authUrl);
  } catch (err) {
    logger.error('OIDC login error:', err);
    return error(res, 'OIDC login failed', 500);
  }
});

// GET /api/v1/oidc/:id/callback — OIDC callback
router.get('/:id/callback', async (req, res) => {
  try {
    const db = getDB();
    const redis = getRedis();
    const { state, code } = req.query;

    // Validate state
    const stateData = await redis.get(`oidc:state:${state}`);
    if (!stateData) return error(res, 'Invalid or expired state', 400);
    await redis.del(`oidc:state:${state}`);

    const { nonce, providerId } = JSON.parse(stateData);
    const provider = await db('oidc').where({ id: providerId }).first();
    if (!provider) return error(res, 'Provider not found', 404);

    const issuer = await Issuer.discover(provider.provider_url);
    const client = new issuer.Client({
      client_id: provider.client_id,
      client_secret: decrypt(provider.client_secret),
      redirect_uris: [`${process.env.SERVER_URL}/api/v1/oidc/${provider.id}/callback`],
      response_types: ['code'],
    });

    const tokenSet = await client.callback(
      `${process.env.SERVER_URL}/api/v1/oidc/${provider.id}/callback`,
      { code, state },
      { nonce, state }
    );

    const userInfo = await client.userinfo(tokenSet);

    // Find or create agent
    let user = await db('users').where({ email: userInfo.email, user_type: 'agent' }).first();
    if (!user) {
      // Auto-create agent on first SSO login
      const agentRole = await db('roles').where({ name: 'Agent' }).first();
      const [newUser] = await db('users').insert({
        user_type: 'agent',
        email: userInfo.email,
        first_name: userInfo.given_name || userInfo.name || userInfo.email.split('@')[0],
        last_name: userInfo.family_name || '',
        avatar_url: userInfo.picture || null,
        is_active: true,
      }).returning('*');
      user = newUser;

      if (agentRole) {
        await db('user_roles').insert({ user_id: user.id, role_id: agentRole.id });
      }
    }

    if (!user.is_active) {
      return res.redirect(`${process.env.APP_URL}/login?error=account_disabled`);
    }

    // Set session
    req.session.userId = user.id;
    req.session.email = user.email;
    req.session.firstName = user.first_name;
    req.session.lastName = user.last_name;

    await db('users').where({ id: user.id }).update({ last_login_at: new Date() });

    return res.redirect(process.env.APP_URL || '/');
  } catch (err) {
    logger.error('OIDC callback error:', err);
    return res.redirect(`${process.env.APP_URL}/login?error=oidc_failed`);
  }
});

module.exports = router;
