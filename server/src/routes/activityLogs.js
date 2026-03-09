const express = require('express');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, paginated, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/activity-logs
router.get('/', perm('activity_logs:read'), async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 50;

    const query = db('activity_logs')
      .leftJoin('users', 'users.id', 'activity_logs.user_id')
      .select(
        'activity_logs.id', 'activity_logs.action',
        'activity_logs.entity_type', 'activity_logs.entity_id',
        'activity_logs.meta', 'activity_logs.ip_address',
        'activity_logs.created_at',
        'users.first_name', 'users.last_name', 'users.email'
      );

    if (req.query.action) query.where('activity_logs.action', req.query.action);
    if (req.query.user_id) query.where('activity_logs.user_id', req.query.user_id);

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
    const logs = await query
      .orderBy('activity_logs.created_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, logs, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List activity logs error:', err);
    return error(res, 'Failed to list activity logs', 500);
  }
});

module.exports = router;
