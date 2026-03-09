const express = require('express');
const { getDB } = require('../database/connection');
const { success, error } = require('../utils/envelope');

const router = express.Router();

// GET /api/v1/config — public app config
router.get('/', async (req, res) => {
  try {
    const db = getDB();
    const settings = await db('settings')
      .whereIn('key', [
        'app.site_name', 'app.logo_url', 'app.favicon_url',
        'app.locale', 'app.timezone',
      ]);

    const config = {};
    settings.forEach(s => {
      const shortKey = s.key.replace('app.', '');
      config[shortKey] = s.value;
    });

    // Get OIDC providers for login page
    const oidcProviders = await db('oidc')
      .where({ is_active: true })
      .select('id', 'name');

    config.oidc_providers = oidcProviders;

    return success(res, config);
  } catch (err) {
    return error(res, 'Failed to load config', 500);
  }
});

module.exports = router;
