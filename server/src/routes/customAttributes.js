const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

router.get('/', perm('custom_attributes:read'), async (req, res) => {
  try {
    const db = getDB();
    const attrs = await db('custom_attribute_definitions').orderBy('sort_order', 'asc');
    return success(res, attrs);
  } catch (err) {
    logger.error('List custom attributes error:', err);
    return error(res, 'Failed to list attributes', 500);
  }
});

router.get('/:id', perm('custom_attributes:read'), async (req, res) => {
  try {
    const db = getDB();
    const attr = await db('custom_attribute_definitions').where({ id: req.params.id }).first();
    if (!attr) return error(res, 'Attribute not found', 404);
    return success(res, attr);
  } catch (err) {
    return error(res, 'Failed to get attribute', 500);
  }
});

router.post('/', perm('custom_attributes:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      key: z.string().min(1).max(200).regex(/^[a-z][a-z0-9_]*$/),
      data_type: z.enum(['text', 'number', 'list', 'date', 'checkbox', 'link']),
      applies_to: z.enum(['conversation', 'contact']),
      description: z.string().optional(),
      options: z.array(z.string()).optional(),
      regex_pattern: z.string().optional(),
      regex_hint: z.string().optional(),
      is_required: z.boolean().optional().default(false),
      sort_order: z.number().int().optional().default(0),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const [attr] = await db('custom_attribute_definitions').insert({
      ...data,
      options: JSON.stringify(data.options || []),
    }).returning('*');

    return created(res, attr);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create custom attribute error:', err);
    return error(res, 'Failed to create attribute', 500);
  }
});

router.put('/:id', perm('custom_attributes:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    ['name', 'description', 'data_type', 'regex_pattern', 'regex_hint', 'is_required', 'sort_order'].forEach(f => {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    });
    if (req.body.options) updates.options = JSON.stringify(req.body.options);
    updates.updated_at = new Date();
    await db('custom_attribute_definitions').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Attribute updated' });
  } catch (err) {
    return error(res, 'Failed to update attribute', 500);
  }
});

router.delete('/:id', perm('custom_attributes:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('custom_attribute_definitions').where({ id: req.params.id }).delete();
    return success(res, { message: 'Attribute deleted' });
  } catch (err) {
    return error(res, 'Failed to delete attribute', 500);
  }
});

module.exports = router;
