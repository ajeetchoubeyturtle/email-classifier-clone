const express = require('express');
const { hash } = require('@node-rs/bcrypt');
const crypto = require('crypto');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, paginated, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

const agentSchema = z.object({
  email: z.string().email(),
  first_name: z.string().min(1).max(100),
  last_name: z.string().max(100).optional().default(''),
  password: z.string().min(8).optional(),
  role_id: z.number().int().positive().optional(),
  team_ids: z.array(z.number().int().positive()).optional(),
  auto_assign_capacity: z.number().int().min(0).optional().default(0),
});

// GET /api/v1/agents — List agents
router.get('/', perm('agents:read'), async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 50;

    const baseQuery = db('users').where({ user_type: 'agent' });

    if (req.query.is_active !== undefined) {
      baseQuery.where({ is_active: req.query.is_active === 'true' });
    }

    const total = await baseQuery.clone().count('* as count').first();
    const agents = await baseQuery.clone()
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url',
              'availability_status', 'auto_assign_capacity', 'is_active',
              'last_login_at', 'created_at')
      .orderBy('first_name', 'asc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    // Attach roles for each agent
    const agentIds = agents.map(a => a.id);
    const userRoles = await db('user_roles')
      .join('roles', 'roles.id', 'user_roles.role_id')
      .whereIn('user_roles.user_id', agentIds)
      .select('user_roles.user_id', 'roles.id as role_id', 'roles.name as role_name');

    const userTeams = await db('team_members')
      .join('teams', 'teams.id', 'team_members.team_id')
      .whereIn('team_members.user_id', agentIds)
      .select('team_members.user_id', 'teams.id as team_id', 'teams.name as team_name');

    const agentsWithRoles = agents.map(agent => ({
      ...agent,
      roles: userRoles.filter(r => r.user_id === agent.id).map(r => ({ id: r.role_id, name: r.role_name })),
      teams: userTeams.filter(t => t.user_id === agent.id).map(t => ({ id: t.team_id, name: t.team_name })),
    }));

    return paginated(res, agentsWithRoles, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List agents error:', err);
    return error(res, 'Failed to list agents', 500);
  }
});

// GET /api/v1/agents/me — Current agent
router.get('/me', async (req, res) => {
  try {
    const db = getDB();
    const user = await db('users')
      .where({ id: req.session.userId })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url',
              'availability_status', 'auto_assign_capacity', 'phone')
      .first();

    if (!user) return error(res, 'User not found', 404);

    const roles = await db('user_roles')
      .join('roles', 'roles.id', 'user_roles.role_id')
      .where('user_roles.user_id', user.id)
      .select('roles.id', 'roles.name', 'roles.permissions');

    const permissions = new Set();
    roles.forEach(r => r.permissions.forEach(p => permissions.add(p)));

    const teams = await db('team_members')
      .join('teams', 'teams.id', 'team_members.team_id')
      .where('team_members.user_id', user.id)
      .select('teams.id', 'teams.name');

    return success(res, {
      ...user,
      roles: roles.map(r => ({ id: r.id, name: r.name })),
      permissions: [...permissions],
      teams,
    });
  } catch (err) {
    logger.error('Get current agent error:', err);
    return error(res, 'Failed to get agent', 500);
  }
});

// PUT /api/v1/agents/me — Update current agent
router.put('/me', async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    const allowed = ['first_name', 'last_name', 'phone', 'availability_status'];
    allowed.forEach(field => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });
    updates.updated_at = new Date();

    await db('users').where({ id: req.session.userId }).update(updates);

    const user = await db('users')
      .where({ id: req.session.userId })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url',
              'availability_status', 'phone')
      .first();

    return success(res, user);
  } catch (err) {
    logger.error('Update current agent error:', err);
    return error(res, 'Failed to update agent', 500);
  }
});

// GET /api/v1/agents/:id
router.get('/:id', perm('agents:read'), async (req, res) => {
  try {
    const db = getDB();
    const agent = await db('users')
      .where({ id: req.params.id, user_type: 'agent' })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url',
              'availability_status', 'auto_assign_capacity', 'is_active',
              'last_login_at', 'created_at')
      .first();

    if (!agent) return error(res, 'Agent not found', 404);

    const roles = await db('user_roles')
      .join('roles', 'roles.id', 'user_roles.role_id')
      .where('user_roles.user_id', agent.id)
      .select('roles.id', 'roles.name');

    const teams = await db('team_members')
      .join('teams', 'teams.id', 'team_members.team_id')
      .where('team_members.user_id', agent.id)
      .select('teams.id', 'teams.name');

    return success(res, { ...agent, roles, teams });
  } catch (err) {
    logger.error('Get agent error:', err);
    return error(res, 'Failed to get agent', 500);
  }
});

// POST /api/v1/agents — Create agent
router.post('/', perm('agents:write'), async (req, res) => {
  try {
    const data = agentSchema.parse(req.body);
    const db = getDB();

    // Check existing
    const existing = await db('users').where({ email: data.email, user_type: 'agent' }).first();
    if (existing) return error(res, 'Agent with this email already exists', 409);

    const hashedPassword = await hash(data.password || 'changeme123', 12);

    const [agent] = await db('users').insert({
      user_type: 'agent',
      email: data.email,
      password_hash: hashedPassword,
      first_name: data.first_name,
      last_name: data.last_name || '',
      auto_assign_capacity: data.auto_assign_capacity || 0,
      is_active: true,
    }).returning('*');

    // Assign role
    if (data.role_id) {
      await db('user_roles').insert({ user_id: agent.id, role_id: data.role_id });
    }

    // Assign teams
    if (data.team_ids && data.team_ids.length > 0) {
      await db('team_members').insert(
        data.team_ids.map(teamId => ({ team_id: teamId, user_id: agent.id }))
      );
    }

    return created(res, { id: agent.id, uuid: agent.uuid, email: agent.email });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create agent error:', err);
    return error(res, 'Failed to create agent', 500);
  }
});

// PUT /api/v1/agents/:id — Update agent
router.put('/:id', perm('agents:write'), async (req, res) => {
  try {
    const db = getDB();
    const agentId = parseInt(req.params.id);
    const updates = {};
    const allowed = ['first_name', 'last_name', 'auto_assign_capacity', 'is_active', 'availability_status'];
    allowed.forEach(field => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    if (req.body.password) {
      updates.password_hash = await hash(req.body.password, 12);
    }

    updates.updated_at = new Date();
    await db('users').where({ id: agentId, user_type: 'agent' }).update(updates);

    // Update role
    if (req.body.role_id) {
      await db('user_roles').where({ user_id: agentId }).delete();
      await db('user_roles').insert({ user_id: agentId, role_id: req.body.role_id });
    }

    // Update teams
    if (req.body.team_ids) {
      await db('team_members').where({ user_id: agentId }).delete();
      if (req.body.team_ids.length > 0) {
        await db('team_members').insert(
          req.body.team_ids.map(teamId => ({ team_id: teamId, user_id: agentId }))
        );
      }
    }

    return success(res, { message: 'Agent updated' });
  } catch (err) {
    logger.error('Update agent error:', err);
    return error(res, 'Failed to update agent', 500);
  }
});

// DELETE /api/v1/agents/:id
router.delete('/:id', perm('agents:delete'), async (req, res) => {
  try {
    const db = getDB();
    const agentId = parseInt(req.params.id);

    if (agentId === req.session.userId) {
      return error(res, 'Cannot delete yourself', 400);
    }

    await db('users').where({ id: agentId, user_type: 'agent' }).update({ is_active: false, updated_at: new Date() });
    return success(res, { message: 'Agent deactivated' });
  } catch (err) {
    logger.error('Delete agent error:', err);
    return error(res, 'Failed to delete agent', 500);
  }
});

// POST /api/v1/agents/:id/api-key — Generate API key
router.post('/:id/api-key', perm('agents:write'), async (req, res) => {
  try {
    const db = getDB();
    const agentId = parseInt(req.params.id);

    const apiKey = crypto.randomBytes(16).toString('hex'); // 32 chars
    const apiSecret = crypto.randomBytes(32).toString('hex'); // 64 chars
    const apiSecretHash = await hash(apiSecret, 12);

    await db('users').where({ id: agentId, user_type: 'agent' }).update({
      api_key: apiKey,
      api_secret_hash: apiSecretHash,
      updated_at: new Date(),
    });

    return success(res, { api_key: apiKey, api_secret: apiSecret });
  } catch (err) {
    logger.error('Generate API key error:', err);
    return error(res, 'Failed to generate API key', 500);
  }
});

// DELETE /api/v1/agents/:id/api-key — Revoke API key
router.delete('/:id/api-key', perm('agents:write'), async (req, res) => {
  try {
    const db = getDB();
    await db('users').where({ id: parseInt(req.params.id), user_type: 'agent' }).update({
      api_key: null,
      api_secret_hash: null,
      updated_at: new Date(),
    });
    return success(res, { message: 'API key revoked' });
  } catch (err) {
    logger.error('Revoke API key error:', err);
    return error(res, 'Failed to revoke API key', 500);
  }
});

// PUT /api/v1/agents/set-password — Admin set password for agent
router.put('/set-password', perm('agents:write'), async (req, res) => {
  try {
    const schema = z.object({
      user_id: z.number().int().positive(),
      new_password: z.string().min(8),
    });
    const { user_id, new_password } = schema.parse(req.body);
    const db = getDB();

    const hashedPassword = await hash(new_password, 12);
    await db('users').where({ id: user_id, user_type: 'agent' }).update({
      password_hash: hashedPassword,
      updated_at: new Date(),
    });

    return success(res, { message: 'Password set' });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Set password error:', err);
    return error(res, 'Failed to set password', 500);
  }
});

module.exports = router;
