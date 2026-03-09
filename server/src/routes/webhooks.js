const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

router.get('/', perm('webhooks:read'), async (req, res) => {
  try {
    const db = getDB();
    const webhooks = await db('webhooks').orderBy('name', 'asc');
    return success(res, webhooks);
  } catch (err) {
    logger.error('List webhooks error:', err);
    return error(res, 'Failed to list webhooks', 500);
  }
});

router.get('/:id', perm('webhooks:read'), async (req, res) => {
  try {
    const db = getDB();
    const webhook = await db('webhooks').where({ id: req.params.id }).first();
    if (!webhook) return error(res, 'Webhook not found', 404);
    return success(res, webhook);
  } catch (err) {
    return error(res, 'Failed to get webhook', 500);
  }
});

router.post('/', perm('webhooks:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      url: z.string().url().max(1000),
      secret: z.string().optional(),
      events: z.array(z.enum([
        'conversation.created', 'conversation.status_changed', 'conversation.tags_changed',
        'conversation.assigned', 'conversation.unassigned', 'message.created', 'message.updated',
      ])),
      is_active: z.boolean().optional().default(true),
      max_retries: z.number().int().min(0).max(10).optional().default(3),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [webhook] = await db('webhooks').insert({
      name: data.name,
      url: data.url,
      secret: data.secret || null,
      events: data.events,
      is_active: data.is_active,
      max_retries: data.max_retries,
    }).returning('*');

    return created(res, webhook);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create webhook error:', err);
    return error(res, 'Failed to create webhook', 500);
  }
});

router.put('/:id', perm('webhooks:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    ['name', 'url', 'secret', 'events', 'is_active', 'max_retries'].forEach(f => {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    });
    updates.updated_at = new Date();
    await db('webhooks').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Webhook updated' });
  } catch (err) {
    return error(res, 'Failed to update webhook', 500);
  }
});

router.delete('/:id', perm('webhooks:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('webhooks').where({ id: req.params.id }).delete();
    return success(res, { message: 'Webhook deleted' });
  } catch (err) {
    return error(res, 'Failed to delete webhook', 500);
  }
});

module.exports = router;
