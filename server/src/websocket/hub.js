const { Server } = require('socket.io');
const { getRedis } = require('../config/redis');
const logger = require('../config/logger');

let io = null;

/**
 * Initialize Socket.IO with the HTTP server
 */
function initSocketIO(server) {
  io = new Server(server, {
    path: '/ws',
    cors: {
      origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const sessionId = socket.handshake.auth?.sessionId;
      const cookie = socket.handshake.headers?.cookie;

      if (!sessionId && !cookie) {
        return next(new Error('Authentication required'));
      }

      // Parse session from Redis
      const redis = getRedis();
      let sid = sessionId;

      if (!sid && cookie) {
        // Extract session ID from cookie
        const match = cookie.match(/libredesk_session=s%3A([^.]+)/);
        if (match) sid = match[1];
      }

      if (!sid) {
        return next(new Error('Invalid session'));
      }

      const sessionData = await redis.get(`sess:${sid}`);
      if (!sessionData) {
        return next(new Error('Session expired'));
      }

      const session = JSON.parse(sessionData);
      if (!session.userId) {
        return next(new Error('Not authenticated'));
      }

      socket.userId = session.userId;
      socket.sessionId = sid;
      next();
    } catch (err) {
      logger.error('WebSocket auth error:', err);
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.userId;
    logger.info(`WebSocket connected: user=${userId}, socket=${socket.id}`);

    // Join user's personal room
    socket.join(`user:${userId}`);

    // Handle joining conversation rooms
    socket.on('conversation:join', (conversationUuid) => {
      socket.join(`conversation:${conversationUuid}`);
      logger.debug(`User ${userId} joined conversation room: ${conversationUuid}`);
    });

    // Handle leaving conversation rooms
    socket.on('conversation:leave', (conversationUuid) => {
      socket.leave(`conversation:${conversationUuid}`);
      logger.debug(`User ${userId} left conversation room: ${conversationUuid}`);
    });

    // Handle typing indicators
    socket.on('typing:start', (data) => {
      if (data.conversationUuid) {
        socket.to(`conversation:${data.conversationUuid}`).emit('typing:start', {
          userId,
          conversationUuid: data.conversationUuid,
        });
      }
    });

    socket.on('typing:stop', (data) => {
      if (data.conversationUuid) {
        socket.to(`conversation:${data.conversationUuid}`).emit('typing:stop', {
          userId,
          conversationUuid: data.conversationUuid,
        });
      }
    });

    // Handle presence / online status
    socket.on('presence:online', () => {
      io.emit('presence:update', { userId, status: 'online' });
    });

    socket.on('disconnect', (reason) => {
      logger.info(`WebSocket disconnected: user=${userId}, reason=${reason}`);
      io.emit('presence:update', { userId, status: 'offline' });
    });
  });

  logger.info('Socket.IO initialized');
  return io;
}

/**
 * Get the Socket.IO instance
 */
function getIO() {
  if (!io) {
    throw new Error('Socket.IO not initialized. Call initSocketIO first.');
  }
  return io;
}

// ─── Emit helpers ─────────────────────────────────────────

/**
 * Emit to a specific conversation room
 */
function emitToConversation(conversationUuid, event, data) {
  if (!io) return;
  io.to(`conversation:${conversationUuid}`).emit(event, data);
}

/**
 * Emit to a specific user
 */
function emitToUser(userId, event, data) {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, data);
}

/**
 * Emit to all connected agents
 */
function emitToAll(event, data) {
  if (!io) return;
  io.emit(event, data);
}

/**
 * Emit a new message event
 */
function emitNewMessage(conversationUuid, message) {
  emitToConversation(conversationUuid, 'message:new', message);
}

/**
 * Emit a conversation update event
 */
function emitConversationUpdate(conversationUuid, update) {
  emitToConversation(conversationUuid, 'conversation:updated', update);
  // Also emit to the global feed so conversation lists update
  emitToAll('conversations:updated', { uuid: conversationUuid, ...update });
}

/**
 * Emit a new conversation event
 */
function emitNewConversation(conversation) {
  emitToAll('conversation:new', conversation);
}

/**
 * Emit a notification to a user
 */
function emitNotification(userId, notification) {
  emitToUser(userId, 'notification:new', notification);
}

/**
 * Emit assignment event
 */
function emitAssignment(conversationUuid, assigneeId, assignedBy) {
  emitToConversation(conversationUuid, 'conversation:assigned', {
    uuid: conversationUuid,
    assignee_id: assigneeId,
    assigned_by: assignedBy,
  });

  if (assigneeId) {
    emitToUser(assigneeId, 'conversation:assigned_to_you', {
      uuid: conversationUuid,
    });
  }
}

module.exports = {
  initSocketIO,
  getIO,
  emitToConversation,
  emitToUser,
  emitToAll,
  emitNewMessage,
  emitConversationUpdate,
  emitNewConversation,
  emitNotification,
  emitAssignment,
};
