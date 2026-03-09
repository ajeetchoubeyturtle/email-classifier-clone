const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const statuses = await db('conversation_statuses').orderBy('sort_order', 'asc');
    return success(res, statuses);
  } catch (err) {
    logger.error('List statuses error:', err);
    return error(res, 'Failed to list statuses', 500);
  }
});

router.post('/', perm('settings:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(100),
      color: z.string().max(20).optional(),
      sort_order: z.number().int().optional().default(0),
    });
    const data = schema.parse(req.body);
    const db = getDB();
    const [status] = await db('conversation_statuses').insert(data).returning('*');
    return created(res, status);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create status error:', err);
    return error(res, 'Failed to create status', 500);
  }
});

router.put('/:id', perm('settings:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.color) updates.color = req.body.color;
    if (req.body.sort_order !== undefined) updates.sort_order = req.body.sort_order;
    updates.updated_at = new Date();
    await db('conversation_statuses').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Status updated' });
  } catch (err) {
    logger.error('Update status error:', err);
    return error(res, 'Failed to update status', 500);
  }
});

router.delete('/:id', perm('settings:write'), async (req, res) => {
  try {
    const db = getDB();
    const status = await db('conversation_statuses').where({ id: req.params.id }).first();
    if (status?.is_default) return error(res, 'Cannot delete default status', 400);
    await db('conversation_statuses').where({ id: req.params.id }).delete();
    return success(res, { message: 'Status deleted' });
  } catch (err) {
    logger.error('Delete status error:', err);
    return error(res, 'Failed to delete status', 500);
  }
});

module.exports = router;
