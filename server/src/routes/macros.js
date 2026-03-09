const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/macros
router.get('/', perm('macros:read'), async (req, res) => {
  try {
    const db = getDB();
    const userId = req.session.userId;

    // Get user's team IDs
    const teamIds = await db('team_members')
      .where({ user_id: userId })
      .pluck('team_id');

    // Get macros visible to user: all, user's teams, user's own
    const macros = await db('macros')
      .where(function() {
        this.where('visibility', 'all')
          .orWhere(function() {
            this.where('visibility', 'team').whereIn('team_id', teamIds);
          })
          .orWhere(function() {
            this.where('visibility', 'user').where('user_id', userId);
          });
      })
      .where({ is_active: true })
      .orderBy('name', 'asc');

    return success(res, macros);
  } catch (err) {
    logger.error('List macros error:', err);
    return error(res, 'Failed to list macros', 500);
  }
});

// GET /api/v1/macros/:id
router.get('/:id', perm('macros:read'), async (req, res) => {
  try {
    const db = getDB();
    const macro = await db('macros').where({ id: req.params.id }).first();
    if (!macro) return error(res, 'Macro not found', 404);
    return success(res, macro);
  } catch (err) {
    logger.error('Get macro error:', err);
    return error(res, 'Failed to get macro', 500);
  }
});

// POST /api/v1/macros
router.post('/', perm('macros:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      description: z.string().optional(),
      actions: z.array(z.object({
        type: z.string(), // assign_team, assign_user, set_status, set_priority, send_reply, send_private_note, add_tags, remove_tags
        value: z.any(),
      })),
      visibility: z.enum(['all', 'team', 'user']).optional().default('all'),
      team_id: z.number().int().positive().optional(),
    });

    const data = schema.parse(req.body);
    const db = getDB();

    const [macro] = await db('macros').insert({
      name: data.name,
      description: data.description || '',
      actions: JSON.stringify(data.actions),
      visibility: data.visibility,
      user_id: data.visibility === 'user' ? req.session.userId : null,
      team_id: data.visibility === 'team' ? data.team_id : null,
    }).returning('*');

    return created(res, macro);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create macro error:', err);
    return error(res, 'Failed to create macro', 500);
  }
});

// PUT /api/v1/macros/:id
router.put('/:id', perm('macros:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.description !== undefined) updates.description = req.body.description;
    if (req.body.actions) updates.actions = JSON.stringify(req.body.actions);
    if (req.body.visibility) updates.visibility = req.body.visibility;
    if (req.body.is_active !== undefined) updates.is_active = req.body.is_active;
    updates.updated_at = new Date();

    await db('macros').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Macro updated' });
  } catch (err) {
    logger.error('Update macro error:', err);
    return error(res, 'Failed to update macro', 500);
  }
});

// DELETE /api/v1/macros/:id
router.delete('/:id', perm('macros:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('macros').where({ id: req.params.id }).delete();
    return success(res, { message: 'Macro deleted' });
  } catch (err) {
    logger.error('Delete macro error:', err);
    return error(res, 'Failed to delete macro', 500);
  }
});

module.exports = router;
