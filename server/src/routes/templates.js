const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

router.get('/', perm('templates:read'), async (req, res) => {
  try {
    const db = getDB();
    const templates = await db('templates').orderBy('name', 'asc');
    return success(res, templates);
  } catch (err) {
    logger.error('List templates error:', err);
    return error(res, 'Failed to list templates', 500);
  }
});

router.get('/:id', perm('templates:read'), async (req, res) => {
  try {
    const db = getDB();
    const template = await db('templates').where({ id: req.params.id }).first();
    if (!template) return error(res, 'Template not found', 404);
    return success(res, template);
  } catch (err) {
    logger.error('Get template error:', err);
    return error(res, 'Failed to get template', 500);
  }
});

router.post('/', perm('templates:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      type: z.enum(['outgoing', 'notification']),
      subject: z.string().max(500).optional(),
      body: z.string().min(1),
      is_default: z.boolean().optional().default(false),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [template] = await db('templates').insert(data).returning('*');
    return created(res, template);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create template error:', err);
    return error(res, 'Failed to create template', 500);
  }
});

router.put('/:id', perm('templates:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    ['name', 'type', 'subject', 'body', 'is_default'].forEach(f => {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    });
    updates.updated_at = new Date();
    await db('templates').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Template updated' });
  } catch (err) {
    logger.error('Update template error:', err);
    return error(res, 'Failed to update template', 500);
  }
});

router.delete('/:id', perm('templates:delete'), async (req, res) => {
  try {
    const db = getDB();
    const template = await db('templates').where({ id: req.params.id }).first();
    if (template?.is_default) return error(res, 'Cannot delete default template', 400);
    await db('templates').where({ id: req.params.id }).delete();
    return success(res, { message: 'Template deleted' });
  } catch (err) {
    logger.error('Delete template error:', err);
    return error(res, 'Failed to delete template', 500);
  }
});

module.exports = router;
