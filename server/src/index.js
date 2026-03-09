require('dotenv').config();
const app = require('./app');
const { initDatabase } = require('./database/connection');
const { initRedis } = require('./config/redis');
const { reinitSessionStore } = require('./middleware/session');
const { initSocketIO } = require('./websocket/hub');
const { initWorkers } = require('./workers');
const logger = require('./config/logger');

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    // Initialize database
    await initDatabase();
    logger.info('Database connected');

    // Initialize Redis
    await initRedis();
    reinitSessionStore();
    logger.info('Redis connected');

    // Start HTTP server
    const server = app.listen(PORT, () => {
      logger.info(`LibreDesk server running on port ${PORT}`);
    });

    // Initialize WebSocket
    initSocketIO(server);
    logger.info('WebSocket hub initialized');

    // Initialize background workers
    await initWorkers();
    logger.info('Background workers started');

    // Graceful shutdown
    const shutdown = async (signal) => {
      logger.info(`${signal} received. Shutting down gracefully...`);
      server.close(() => {
        logger.info('HTTP server closed');
        process.exit(0);
      });
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    logger.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
