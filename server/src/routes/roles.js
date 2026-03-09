const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/roles
router.get('/', perm('roles:read'), async (req, res) => {
  try {
    const db = getDB();
    const roles = await db('roles').orderBy('name', 'asc');
    return success(res, roles);
  } catch (err) {
    logger.error('List roles error:', err);
    return error(res, 'Failed to list roles', 500);
  }
});

// GET /api/v1/roles/:id
router.get('/:id', perm('roles:read'), async (req, res) => {
  try {
    const db = getDB();
    const role = await db('roles').where({ id: req.params.id }).first();
    if (!role) return error(res, 'Role not found', 404);
    return success(res, role);
  } catch (err) {
    logger.error('Get role error:', err);
    return error(res, 'Failed to get role', 500);
  }
});

// POST /api/v1/roles
router.post('/', perm('roles:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(100),
      description: z.string().optional(),
      permissions: z.array(z.string()).optional().default([]),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [role] = await db('roles').insert({
      name: data.name,
      description: data.description || '',
      permissions: data.permissions,
    }).returning('*');

    return created(res, role);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create role error:', err);
    return error(res, 'Failed to create role', 500);
  }
});

// PUT /api/v1/roles/:id
router.put('/:id', perm('roles:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.description !== undefined) updates.description = req.body.description;
    if (req.body.permissions) updates.permissions = req.body.permissions;
    updates.updated_at = new Date();

    await db('roles').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Role updated' });
  } catch (err) {
    logger.error('Update role error:', err);
    return error(res, 'Failed to update role', 500);
  }
});

// DELETE /api/v1/roles/:id
router.delete('/:id', perm('roles:delete'), async (req, res) => {
  try {
    const db = getDB();
    // Don't delete built-in roles
    const role = await db('roles').where({ id: req.params.id }).first();
    if (role && (role.name === 'Admin' || role.name === 'Agent')) {
      return error(res, 'Cannot delete built-in roles', 400);
    }
    await db('roles').where({ id: req.params.id }).delete();
    return success(res, { message: 'Role deleted' });
  } catch (err) {
    logger.error('Delete role error:', err);
    return error(res, 'Failed to delete role', 500);
  }
});

module.exports = router;
