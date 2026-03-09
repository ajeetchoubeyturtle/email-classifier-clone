require('dotenv').config();
const { initDatabase } = require('./connection');
const logger = require('../config/logger');

async function migrate() {
  try {
    const db = await initDatabase();
    logger.info('Running migrations...');
    await db.migrate.latest();
    logger.info('Migrations completed');

    if (process.argv.includes('--seed')) {
      logger.info('Running seeds...');
      await db.seed.run();
      logger.info('Seeds completed');
    }

    await db.destroy();
    process.exit(0);
  } catch (err) {
    logger.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
