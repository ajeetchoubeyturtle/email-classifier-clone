const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/automations/rules
router.get('/rules', perm('automations:read'), async (req, res) => {
  try {
    const db = getDB();
    const rules = await db('automation_rules').orderBy('sort_order', 'asc');
    return success(res, rules);
  } catch (err) {
    logger.error('List automation rules error:', err);
    return error(res, 'Failed to list rules', 500);
  }
});

// GET /api/v1/automations/rules/:id
router.get('/rules/:id', perm('automations:read'), async (req, res) => {
  try {
    const db = getDB();
    const rule = await db('automation_rules').where({ id: req.params.id }).first();
    if (!rule) return error(res, 'Rule not found', 404);
    return success(res, rule);
  } catch (err) {
    logger.error('Get automation rule error:', err);
    return error(res, 'Failed to get rule', 500);
  }
});

// POST /api/v1/automations/rules
router.post('/rules', perm('automations:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      description: z.string().optional(),
      execution_mode: z.enum(['all', 'first_match']).optional().default('all'),
      rules: z.array(z.object({
        conditions: z.array(z.object({
          field: z.string(),
          operator: z.string(),
          value: z.any(),
        })),
        condition_operator: z.enum(['and', 'or']).optional().default('and'),
        actions: z.array(z.object({
          type: z.string(),
          value: z.any(),
        })),
      })),
      is_active: z.boolean().optional().default(true),
      sort_order: z.number().int().optional().default(0),
    });

    const data = schema.parse(req.body);
    const db = getDB();

    const [rule] = await db('automation_rules').insert({
      name: data.name,
      description: data.description || '',
      execution_mode: data.execution_mode,
      rules: JSON.stringify(data.rules),
      is_active: data.is_active,
      sort_order: data.sort_order,
    }).returning('*');

    return created(res, rule);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create automation rule error:', err);
    return error(res, 'Failed to create rule', 500);
  }
});

// PUT /api/v1/automations/rules/:id
router.put('/rules/:id', perm('automations:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.description !== undefined) updates.description = req.body.description;
    if (req.body.execution_mode) updates.execution_mode = req.body.execution_mode;
    if (req.body.rules) updates.rules = JSON.stringify(req.body.rules);
    if (req.body.is_active !== undefined) updates.is_active = req.body.is_active;
    if (req.body.sort_order !== undefined) updates.sort_order = req.body.sort_order;
    updates.updated_at = new Date();

    await db('automation_rules').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Rule updated' });
  } catch (err) {
    logger.error('Update automation rule error:', err);
    return error(res, 'Failed to update rule', 500);
  }
});

// DELETE /api/v1/automations/rules/:id
router.delete('/rules/:id', perm('automations:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('automation_rules').where({ id: req.params.id }).delete();
    return success(res, { message: 'Rule deleted' });
  } catch (err) {
    logger.error('Delete automation rule error:', err);
    return error(res, 'Failed to delete rule', 500);
  }
});

module.exports = router;
