const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const { encrypt, decrypt } = require('../utils/crypto');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/inboxes
router.get('/', perm('inboxes:read'), async (req, res) => {
  try {
    const db = getDB();
    const inboxes = await db('inboxes').orderBy('name', 'asc');
    // Mask sensitive config
    const masked = inboxes.map(inbox => ({
      ...inbox,
      config: maskInboxConfig(inbox.config),
    }));
    return success(res, masked);
  } catch (err) {
    logger.error('List inboxes error:', err);
    return error(res, 'Failed to list inboxes', 500);
  }
});

// GET /api/v1/inboxes/:id
router.get('/:id', perm('inboxes:read'), async (req, res) => {
  try {
    const db = getDB();
    const inbox = await db('inboxes').where({ id: req.params.id }).first();
    if (!inbox) return error(res, 'Inbox not found', 404);
    inbox.config = maskInboxConfig(inbox.config);
    return success(res, inbox);
  } catch (err) {
    logger.error('Get inbox error:', err);
    return error(res, 'Failed to get inbox', 500);
  }
});

// POST /api/v1/inboxes
router.post('/', perm('inboxes:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      channel: z.enum(['email']).default('email'),
      from_email: z.string().email(),
      from_name: z.string().max(200).optional(),
      auth_type: z.enum(['password', 'oauth2', 'microsoft_graph']).optional().default('password'),
      config: z.object({
        // IMAP/SMTP config (for password and oauth2 auth types)
        imap_host: z.string().optional(),
        imap_port: z.number().optional(),
        imap_user: z.string().optional(),
        imap_password: z.string().optional(),
        imap_tls: z.boolean().optional().default(true),
        imap_mailbox: z.string().optional().default('INBOX'),
        smtp_host: z.string().optional(),
        smtp_port: z.number().optional(),
        smtp_user: z.string().optional(),
        smtp_password: z.string().optional(),
        smtp_tls: z.boolean().optional().default(true),
        // OAuth config (for oauth2 auth type)
        oauth_provider: z.string().optional(),
        oauth_client_id: z.string().optional(),
        oauth_client_secret: z.string().optional(),
        oauth_refresh_token: z.string().optional(),
        oauth_tenant_id: z.string().optional(),
        // Microsoft Graph config (for microsoft_graph auth type)
        graph_client_id: z.string().optional(),
        graph_client_secret: z.string().optional(),
        graph_tenant_id: z.string().optional(),
        graph_mailbox_email: z.string().optional(),
        graph_read_interval: z.string().optional().default('10s'),
        // Plus-addressing
        enable_plus_addressing: z.boolean().optional().default(false),
      }).optional().default({}),
    });

    const data = schema.parse(req.body);
    const db = getDB();

    // Encrypt sensitive config fields
    const config = { ...data.config };
    if (config.imap_password) config.imap_password = encrypt(config.imap_password);
    if (config.smtp_password) config.smtp_password = encrypt(config.smtp_password);
    if (config.oauth_client_secret) config.oauth_client_secret = encrypt(config.oauth_client_secret);
    if (config.oauth_refresh_token) config.oauth_refresh_token = encrypt(config.oauth_refresh_token);
    if (config.graph_client_secret) config.graph_client_secret = encrypt(config.graph_client_secret);

    const [inbox] = await db('inboxes').insert({
      name: data.name,
      channel: data.channel,
      from_email: data.from_email,
      from_name: data.from_name || data.name,
      auth_type: data.auth_type,
      config: JSON.stringify(config),
    }).returning('*');

    return created(res, { id: inbox.id, name: inbox.name });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create inbox error:', err);
    return error(res, 'Failed to create inbox', 500);
  }
});

// PUT /api/v1/inboxes/:id
router.put('/:id', perm('inboxes:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.from_email) updates.from_email = req.body.from_email;
    if (req.body.from_name) updates.from_name = req.body.from_name;
    if (req.body.is_active !== undefined) updates.is_active = req.body.is_active;
    if (req.body.auth_type) updates.auth_type = req.body.auth_type;

    if (req.body.config) {
      const config = { ...req.body.config };
      if (config.imap_password) config.imap_password = encrypt(config.imap_password);
      if (config.smtp_password) config.smtp_password = encrypt(config.smtp_password);
      if (config.oauth_client_secret) config.oauth_client_secret = encrypt(config.oauth_client_secret);
      if (config.oauth_refresh_token) config.oauth_refresh_token = encrypt(config.oauth_refresh_token);
      if (config.graph_client_secret) config.graph_client_secret = encrypt(config.graph_client_secret);
      updates.config = JSON.stringify(config);
    }

    updates.updated_at = new Date();
    await db('inboxes').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Inbox updated' });
  } catch (err) {
    logger.error('Update inbox error:', err);
    return error(res, 'Failed to update inbox', 500);
  }
});

// DELETE /api/v1/inboxes/:id
router.delete('/:id', perm('inboxes:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('inboxes').where({ id: req.params.id }).update({ is_active: false, updated_at: new Date() });
    return success(res, { message: 'Inbox deactivated' });
  } catch (err) {
    logger.error('Delete inbox error:', err);
    return error(res, 'Failed to delete inbox', 500);
  }
});

function maskInboxConfig(config) {
  if (!config) return {};
  const masked = typeof config === 'string' ? JSON.parse(config) : { ...config };
  const sensitiveFields = [
    'imap_password', 'smtp_password', 'oauth_client_secret', 'oauth_refresh_token',
    'graph_client_secret',
  ];
  sensitiveFields.forEach(field => {
    if (masked[field]) masked[field] = '••••••••';
  });
  // Also mask nested oauth fields
  if (masked.oauth) {
    if (masked.oauth.access_token) masked.oauth.access_token = '••••••••';
    if (masked.oauth.refresh_token) masked.oauth.refresh_token = '••••••••';
    if (masked.oauth.client_secret) masked.oauth.client_secret = '••••••••';
  }
  return masked;
}

module.exports = router;
