const express = require('express');
const { getDB } = require('../database/connection');
const { success, paginated, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/notifications
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 20;

    const query = db('user_notifications')
      .where({ user_id: req.session.userId })
      .select('*');

    const total = await query.clone().clearSelect().count('* as count').first();
    const notifications = await query
      .orderBy('created_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, notifications, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List notifications error:', err);
    return error(res, 'Failed to list notifications', 500);
  }
});

// GET /api/v1/notifications/stats
router.get('/stats', async (req, res) => {
  try {
    const db = getDB();
    const unread = await db('user_notifications')
      .where({ user_id: req.session.userId, is_read: false })
      .count('* as count')
      .first();
    return success(res, { unread_count: parseInt(unread.count) });
  } catch (err) {
    return error(res, 'Failed to get stats', 500);
  }
});

// PUT /api/v1/notifications/:id/read
router.put('/:id/read', async (req, res) => {
  try {
    const db = getDB();
    await db('user_notifications')
      .where({ id: req.params.id, user_id: req.session.userId })
      .update({ is_read: true, read_at: new Date() });
    return success(res);
  } catch (err) {
    return error(res, 'Failed to mark read', 500);
  }
});

// PUT /api/v1/notifications/read-all
router.put('/read-all', async (req, res) => {
  try {
    const db = getDB();
    await db('user_notifications')
      .where({ user_id: req.session.userId, is_read: false })
      .update({ is_read: true, read_at: new Date() });
    return success(res);
  } catch (err) {
    return error(res, 'Failed to mark all read', 500);
  }
});

// DELETE /api/v1/notifications/:id
router.delete('/:id', async (req, res) => {
  try {
    const db = getDB();
    await db('user_notifications')
      .where({ id: req.params.id, user_id: req.session.userId })
      .delete();
    return success(res);
  } catch (err) {
    return error(res, 'Failed to delete notification', 500);
  }
});

// DELETE /api/v1/notifications — clear all
router.delete('/', async (req, res) => {
  try {
    const db = getDB();
    await db('user_notifications').where({ user_id: req.session.userId }).delete();
    return success(res);
  } catch (err) {
    return error(res, 'Failed to clear notifications', 500);
  }
});

module.exports = router;
