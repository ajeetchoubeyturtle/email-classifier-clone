const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/views/me — user's personal views
router.get('/me', async (req, res) => {
  try {
    const db = getDB();
    const views = await db('views')
      .where({ user_id: req.session.userId, type: 'user' })
      .orderBy('sort_order', 'asc');
    return success(res, views);
  } catch (err) {
    logger.error('List user views error:', err);
    return error(res, 'Failed to list views', 500);
  }
});

// GET /api/v1/views/shared — shared views
router.get('/shared', async (req, res) => {
  try {
    const db = getDB();
    const views = await db('views')
      .where({ type: 'shared' })
      .orderBy('sort_order', 'asc');
    return success(res, views);
  } catch (err) {
    logger.error('List shared views error:', err);
    return error(res, 'Failed to list views', 500);
  }
});

// GET /api/v1/views/:id/conversations — conversations matching a view's filters
router.get('/:id/conversations', async (req, res) => {
  try {
    const db = getDB();
    const view = await db('views').where({ id: req.params.id }).first();
    if (!view) return error(res, 'View not found', 404);

    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 20;
    const filters = view.filters || {};

    const query = db('conversations as c')
      .leftJoin('conversation_statuses as cs', 'cs.id', 'c.status_id')
      .leftJoin('conversation_priorities as cp', 'cp.id', 'c.priority_id')
      .leftJoin('users as contact', 'contact.id', 'c.contact_id')
      .leftJoin('users as assignee', 'assignee.id', 'c.assigned_user_id')
      .leftJoin('teams as t', 't.id', 'c.assigned_team_id')
      .select(
        'c.id', 'c.uuid', 'c.reference_number', 'c.subject',
        'cs.name as status_name', 'cs.color as status_color',
        'cp.name as priority_name', 'cp.color as priority_color',
        'contact.first_name as contact_first_name',
        'contact.last_name as contact_last_name',
        'assignee.first_name as assignee_first_name',
        'assignee.last_name as assignee_last_name',
        't.name as team_name',
        'c.last_message_preview', 'c.last_message_at', 'c.created_at'
      );

    // Apply view filters
    if (filters.status_id) query.where('c.status_id', filters.status_id);
    if (filters.priority_id) query.where('c.priority_id', filters.priority_id);
    if (filters.inbox_id) query.where('c.inbox_id', filters.inbox_id);
    if (filters.assigned_user_id) query.where('c.assigned_user_id', filters.assigned_user_id);
    if (filters.assigned_team_id) query.where('c.assigned_team_id', filters.assigned_team_id);
    if (filters.unassigned) query.whereNull('c.assigned_user_id');
    if (filters.tag_ids && filters.tag_ids.length > 0) {
      query.whereIn('c.id',
        db('conversation_tags').whereIn('tag_id', filters.tag_ids).select('conversation_id')
      );
    }

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();

    const sortField = view.sort?.field || 'c.last_message_at';
    const sortDir = view.sort?.direction || 'desc';
    const conversations = await query
      .orderBy(sortField, sortDir)
      .offset((page - 1) * perPage)
      .limit(perPage);

    return success(res, {
      data: conversations,
      meta: {
        total: parseInt(total.count),
        page,
        per_page: perPage,
        total_pages: Math.ceil(parseInt(total.count) / perPage),
      },
    });
  } catch (err) {
    logger.error('List view conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// POST /api/v1/views — create personal view
router.post('/', perm('views:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      filters: z.object({}).passthrough(),
      sort: z.object({}).passthrough().optional(),
      sort_order: z.number().int().optional().default(0),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [view] = await db('views').insert({
      name: data.name,
      type: 'user',
      user_id: req.session.userId,
      filters: JSON.stringify(data.filters),
      sort: JSON.stringify(data.sort || {}),
      sort_order: data.sort_order,
    }).returning('*');

    return created(res, view);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create view error:', err);
    return error(res, 'Failed to create view', 500);
  }
});

// POST /api/v1/views/shared — create shared view (admin)
router.post('/shared', perm('views:write_shared'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      filters: z.object({}).passthrough(),
      sort: z.object({}).passthrough().optional(),
      sort_order: z.number().int().optional().default(0),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [view] = await db('views').insert({
      name: data.name,
      type: 'shared',
      user_id: req.session.userId,
      filters: JSON.stringify(data.filters),
      sort: JSON.stringify(data.sort || {}),
      sort_order: data.sort_order,
    }).returning('*');

    return created(res, view);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create shared view error:', err);
    return error(res, 'Failed to create view', 500);
  }
});

// PUT /api/v1/views/:id
router.put('/:id', perm('views:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.filters) updates.filters = JSON.stringify(req.body.filters);
    if (req.body.sort) updates.sort = JSON.stringify(req.body.sort);
    if (req.body.sort_order !== undefined) updates.sort_order = req.body.sort_order;
    updates.updated_at = new Date();
    await db('views').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'View updated' });
  } catch (err) {
    logger.error('Update view error:', err);
    return error(res, 'Failed to update view', 500);
  }
});

// DELETE /api/v1/views/:id
router.delete('/:id', perm('views:write'), async (req, res) => {
  try {
    const db = getDB();
    await db('views').where({ id: req.params.id }).delete();
    return success(res, { message: 'View deleted' });
  } catch (err) {
    logger.error('Delete view error:', err);
    return error(res, 'Failed to delete view', 500);
  }
});

module.exports = router;
