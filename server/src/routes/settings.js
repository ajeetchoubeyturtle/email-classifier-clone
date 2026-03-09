const express = require('express');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, error } = require('../utils/envelope');
const { encrypt, decrypt } = require('../utils/crypto');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/settings
router.get('/', perm('settings:read'), async (req, res) => {
  try {
    const db = getDB();
    const settings = await db('settings');

    const result = {};
    settings.forEach(s => {
      let value = s.value;
      // Don't expose encrypted values
      if (s.is_encrypted && value) {
        value = '••••••••';
      }
      result[s.key] = value;
    });

    return success(res, result);
  } catch (err) {
    logger.error('Get settings error:', err);
    return error(res, 'Failed to get settings', 500);
  }
});

// PUT /api/v1/settings
router.put('/', perm('settings:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = req.body;

    for (const [key, value] of Object.entries(updates)) {
      const existing = await db('settings').where({ key }).first();

      if (existing) {
        const updateData = { updated_at: new Date() };
        if (existing.is_encrypted && value && value !== '••••••••') {
          updateData.value = JSON.stringify(encrypt(typeof value === 'string' ? value : JSON.stringify(value)));
        } else if (value !== '••••••••') {
          updateData.value = JSON.stringify(value);
        }
        await db('settings').where({ key }).update(updateData);
      } else {
        await db('settings').insert({
          key,
          value: JSON.stringify(value),
        });
      }
    }

    return success(res, { message: 'Settings updated' });
  } catch (err) {
    logger.error('Update settings error:', err);
    return error(res, 'Failed to update settings', 500);
  }
});

module.exports = router;
