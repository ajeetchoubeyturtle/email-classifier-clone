const express = require('express');
const { getDB } = require('../database/connection');
const { success, paginated, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/search/conversations
router.get('/conversations', async (req, res) => {
  try {
    const { q, page: p, per_page: pp } = req.query;
    if (!q) return error(res, 'Search query required', 400);

    const db = getDB();
    const page = parseInt(p) || 1;
    const perPage = parseInt(pp) || 20;

    const query = db('conversations as c')
      .leftJoin('conversation_statuses as cs', 'cs.id', 'c.status_id')
      .leftJoin('users as contact', 'contact.id', 'c.contact_id')
      .leftJoin('users as assignee', 'assignee.id', 'c.assigned_user_id')
      .where(function() {
        this.whereILike('c.subject', `%${q}%`)
          .orWhere('c.reference_number', isNaN(q) ? -1 : parseInt(q));
      })
      .select(
        'c.id', 'c.uuid', 'c.reference_number', 'c.subject',
        'cs.name as status_name', 'cs.color as status_color',
        'contact.first_name as contact_first_name',
        'contact.last_name as contact_last_name',
        'assignee.first_name as assignee_first_name',
        'assignee.last_name as assignee_last_name',
        'c.last_message_at', 'c.created_at'
      );

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
    const results = await query
      .orderBy('c.last_message_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, results, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('Search conversations error:', err);
    return error(res, 'Search failed', 500);
  }
});

// GET /api/v1/search/messages
router.get('/messages', async (req, res) => {
  try {
    const { q, page: p, per_page: pp } = req.query;
    if (!q) return error(res, 'Search query required', 400);

    const db = getDB();
    const page = parseInt(p) || 1;
    const perPage = parseInt(pp) || 20;

    const query = db('conversation_messages as m')
      .join('conversations as c', 'c.id', 'm.conversation_id')
      .leftJoin('users as sender', 'sender.id', 'm.sender_id')
      .whereILike('m.content_text', `%${q}%`)
      .select(
        'm.id', 'm.uuid', 'm.content_text', 'm.type', 'm.created_at',
        'c.uuid as conversation_uuid', 'c.subject as conversation_subject',
        'c.reference_number',
        'sender.first_name as sender_first_name',
        'sender.last_name as sender_last_name'
      );

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
    const results = await query
      .orderBy('m.created_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, results, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('Search messages error:', err);
    return error(res, 'Search failed', 500);
  }
});

// GET /api/v1/search/contacts
router.get('/contacts', async (req, res) => {
  try {
    const { q, page: p, per_page: pp } = req.query;
    if (!q) return error(res, 'Search query required', 400);

    const db = getDB();
    const page = parseInt(p) || 1;
    const perPage = parseInt(pp) || 20;

    const query = db('users')
      .where('user_type', 'contact')
      .where(function() {
        this.whereILike('email', `%${q}%`)
          .orWhereILike('first_name', `%${q}%`)
          .orWhereILike('last_name', `%${q}%`);
      })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url', 'created_at');

    const total = await query.clone().clearSelect().count('* as count').first();
    const results = await query
      .orderBy('first_name', 'asc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, results, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('Search contacts error:', err);
    return error(res, 'Search failed', 500);
  }
});

module.exports = router;
