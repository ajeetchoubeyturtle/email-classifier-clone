const express = require('express');
const { getDB } = require('../database/connection');
const { success, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const priorities = await db('conversation_priorities').orderBy('sort_order', 'asc');
    return success(res, priorities);
  } catch (err) {
    logger.error('List priorities error:', err);
    return error(res, 'Failed to list priorities', 500);
  }
});

router.put('/:id', async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.color) updates.color = req.body.color;
    if (req.body.sort_order !== undefined) updates.sort_order = req.body.sort_order;
    updates.updated_at = new Date();
    await db('conversation_priorities').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Priority updated' });
  } catch (err) {
    logger.error('Update priority error:', err);
    return error(res, 'Failed to update priority', 500);
  }
});

module.exports = router;
