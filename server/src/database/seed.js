require('dotenv').config();
const { initDatabase } = require('./connection');
const logger = require('../config/logger');

async function seed() {
  try {
    const db = await initDatabase();
    logger.info('Running seeds...');
    await db.seed.run();
    logger.info('Seeds completed');
    await db.destroy();
    process.exit(0);
  } catch (err) {
    logger.error('Seed failed:', err);
    process.exit(1);
  }
}

seed();
