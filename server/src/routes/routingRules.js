/**
 * Routing Rules Routes
 *
 * CRUD operations for email routing rules that map
 * classifier event labels to teams.
 *
 * GET    /api/v1/routing-rules       – List all rules
 * GET    /api/v1/routing-rules/:id   – Get a single rule
 * POST   /api/v1/routing-rules       – Create/upsert a rule
 * PUT    /api/v1/routing-rules/:id   – Update a rule
 * DELETE /api/v1/routing-rules/:id   – Delete a rule
 */
const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

const ruleSchema = z.object({
  event_label: z.string().min(1).max(500),
  display_name: z.string().max(255).optional(),
  team_id: z.number().int().positive().nullable().optional(),
  priority_id: z.number().int().positive().nullable().optional(),
  is_active: z.boolean().optional().default(true),
  notes: z.string().max(2000).optional().default(''),
});

// GET /api/v1/routing-rules
router.get('/', perm('inboxes:read'), async (req, res) => {
  try {
    const db = getDB();
    const rules = await db('email_routing_rules')
      .leftJoin('teams', 'email_routing_rules.team_id', 'teams.id')
      .leftJoin('conversation_priorities', 'email_routing_rules.priority_id', 'conversation_priorities.id')
      .select(
        'email_routing_rules.*',
        'teams.name as team_name',
        'conversation_priorities.name as priority_name'
      )
      .orderBy('email_routing_rules.event_label', 'asc');

    return success(res, rules);
  } catch (err) {
    logger.error('List routing rules error:', err);
    return error(res, 'Failed to list routing rules', 500);
  }
});

// GET /api/v1/routing-rules/:id
router.get('/:id', perm('inboxes:read'), async (req, res) => {
  try {
    const db = getDB();
    const rule = await db('email_routing_rules')
      .where({ 'email_routing_rules.id': req.params.id })
      .leftJoin('teams', 'email_routing_rules.team_id', 'teams.id')
      .select('email_routing_rules.*', 'teams.name as team_name')
      .first();

    if (!rule) return error(res, 'Routing rule not found', 404);
    return success(res, rule);
  } catch (err) {
    logger.error('Get routing rule error:', err);
    return error(res, 'Failed to get routing rule', 500);
  }
});

// POST /api/v1/routing-rules
router.post('/', perm('inboxes:write'), async (req, res) => {
  try {
    const data = ruleSchema.parse(req.body);
    const db = getDB();

    const [rule] = await db.raw(`
      INSERT INTO email_routing_rules (event_label, display_name, team_id, priority_id, is_active, notes)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (event_label) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        team_id      = EXCLUDED.team_id,
        priority_id  = EXCLUDED.priority_id,
        is_active    = EXCLUDED.is_active,
        notes        = EXCLUDED.notes,
        updated_at   = NOW()
      RETURNING *
    `, [data.event_label, data.display_name || null, data.team_id || null, data.priority_id || null, data.is_active, data.notes])
      .then(r => r.rows);

    return created(res, rule);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create routing rule error:', err);
    return error(res, 'Failed to create routing rule', 500);
  }
});

// PUT /api/v1/routing-rules/:id
router.put('/:id', perm('inboxes:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};

    if (req.body.display_name !== undefined) updates.display_name = req.body.display_name;
    if (req.body.team_id !== undefined) updates.team_id = req.body.team_id;
    if (req.body.priority_id !== undefined) updates.priority_id = req.body.priority_id;
    if (req.body.is_active !== undefined) updates.is_active = req.body.is_active;
    if (req.body.notes !== undefined) updates.notes = req.body.notes;
    updates.updated_at = new Date();

    const [rule] = await db('email_routing_rules')
      .where({ id: req.params.id })
      .update(updates)
      .returning('*');

    if (!rule) return error(res, 'Routing rule not found', 404);
    return success(res, rule);
  } catch (err) {
    logger.error('Update routing rule error:', err);
    return error(res, 'Failed to update routing rule', 500);
  }
});

// DELETE /api/v1/routing-rules/:id
router.delete('/:id', perm('inboxes:write'), async (req, res) => {
  try {
    const db = getDB();
    const deleted = await db('email_routing_rules').where({ id: req.params.id }).del();
    if (!deleted) return error(res, 'Routing rule not found', 404);
    return success(res, { message: 'Routing rule deleted' });
  } catch (err) {
    logger.error('Delete routing rule error:', err);
    return error(res, 'Failed to delete routing rule', 500);
  }
});

module.exports = router;
