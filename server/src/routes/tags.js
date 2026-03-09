const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// ===================== TAGS =====================
router.get('/', perm('tags:read'), async (req, res) => {
  try {
    const db = getDB();
    const tags = await db('tags').orderBy('name', 'asc');
    return success(res, tags);
  } catch (err) {
    logger.error('List tags error:', err);
    return error(res, 'Failed to list tags', 500);
  }
});

router.post('/', perm('tags:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(100),
      color: z.string().max(20).optional().default('#6B7280'),
    });
    const data = schema.parse(req.body);
    const db = getDB();
    const [tag] = await db('tags').insert(data).returning('*');
    return created(res, tag);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create tag error:', err);
    return error(res, 'Failed to create tag', 500);
  }
});

router.put('/:id', perm('tags:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.color) updates.color = req.body.color;
    updates.updated_at = new Date();
    await db('tags').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Tag updated' });
  } catch (err) {
    logger.error('Update tag error:', err);
    return error(res, 'Failed to update tag', 500);
  }
});

router.delete('/:id', perm('tags:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('tags').where({ id: req.params.id }).delete();
    return success(res, { message: 'Tag deleted' });
  } catch (err) {
    logger.error('Delete tag error:', err);
    return error(res, 'Failed to delete tag', 500);
  }
});

module.exports = router;
