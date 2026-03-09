const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, paginated, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/teams
router.get('/', perm('teams:read'), async (req, res) => {
  try {
    const db = getDB();
    const teams = await db('teams').orderBy('name', 'asc');

    // Get member counts
    const memberCounts = await db('team_members')
      .select('team_id')
      .count('* as count')
      .groupBy('team_id');

    const teamsWithCounts = teams.map(t => ({
      ...t,
      member_count: parseInt(memberCounts.find(m => m.team_id === t.id)?.count || 0),
    }));

    return success(res, teamsWithCounts);
  } catch (err) {
    logger.error('List teams error:', err);
    return error(res, 'Failed to list teams', 500);
  }
});

// GET /api/v1/teams/:id
router.get('/:id', perm('teams:read'), async (req, res) => {
  try {
    const db = getDB();
    const team = await db('teams').where({ id: req.params.id }).first();
    if (!team) return error(res, 'Team not found', 404);

    team.members = await db('team_members')
      .join('users', 'users.id', 'team_members.user_id')
      .where('team_members.team_id', team.id)
      .select('users.id', 'users.first_name', 'users.last_name', 'users.email',
              'users.avatar_url', 'users.availability_status');

    return success(res, team);
  } catch (err) {
    logger.error('Get team error:', err);
    return error(res, 'Failed to get team', 500);
  }
});

// GET /api/v1/teams/:id/conversations/unassigned
router.get('/:id/conversations/unassigned', async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 20;

    const query = db('conversations as c')
      .leftJoin('conversation_statuses as cs', 'cs.id', 'c.status_id')
      .leftJoin('conversation_priorities as cp', 'cp.id', 'c.priority_id')
      .leftJoin('users as contact', 'contact.id', 'c.contact_id')
      .where('c.assigned_team_id', req.params.id)
      .whereNull('c.assigned_user_id')
      .select(
        'c.id', 'c.uuid', 'c.reference_number', 'c.subject',
        'cs.name as status_name', 'cs.color as status_color',
        'cp.name as priority_name',
        'contact.first_name as contact_first_name',
        'contact.last_name as contact_last_name',
        'c.last_message_preview', 'c.last_message_at', 'c.created_at'
      );

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
    const conversations = await query
      .orderBy('c.last_message_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, conversations, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List team unassigned conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// POST /api/v1/teams
router.post('/', perm('teams:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      description: z.string().optional(),
      assignment_type: z.enum(['manual', 'round_robin']).optional().default('manual'),
      member_ids: z.array(z.number().int().positive()).optional(),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [team] = await db('teams').insert({
      name: data.name,
      description: data.description || '',
      assignment_type: data.assignment_type,
    }).returning('*');

    if (data.member_ids && data.member_ids.length > 0) {
      await db('team_members').insert(
        data.member_ids.map(userId => ({ team_id: team.id, user_id: userId }))
      );
    }

    return created(res, team);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create team error:', err);
    return error(res, 'Failed to create team', 500);
  }
});

// PUT /api/v1/teams/:id
router.put('/:id', perm('teams:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    ['name', 'description', 'assignment_type', 'is_active'].forEach(f => {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    });
    updates.updated_at = new Date();

    await db('teams').where({ id: req.params.id }).update(updates);

    if (req.body.member_ids) {
      await db('team_members').where({ team_id: req.params.id }).delete();
      if (req.body.member_ids.length > 0) {
        await db('team_members').insert(
          req.body.member_ids.map(userId => ({ team_id: parseInt(req.params.id), user_id: userId }))
        );
      }
    }

    return success(res, { message: 'Team updated' });
  } catch (err) {
    logger.error('Update team error:', err);
    return error(res, 'Failed to update team', 500);
  }
});

// DELETE /api/v1/teams/:id
router.delete('/:id', perm('teams:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('teams').where({ id: req.params.id }).delete();
    return success(res, { message: 'Team deleted' });
  } catch (err) {
    logger.error('Delete team error:', err);
    return error(res, 'Failed to delete team', 500);
  }
});

module.exports = router;
