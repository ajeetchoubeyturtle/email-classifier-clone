const express = require('express');
const { auth, tryAuth, perm, loadUser } = require('../middleware/auth');

// Import route modules
const authRoutes = require('./auth');
const agentRoutes = require('./agents');
const conversationRoutes = require('./conversations');
const messageRoutes = require('./messages');
const teamRoutes = require('./teams');
const roleRoutes = require('./roles');
const tagRoutes = require('./tags');
const statusRoutes = require('./statuses');
const priorityRoutes = require('./priorities');
const inboxRoutes = require('./inboxes');
const templateRoutes = require('./templates');
const automationRoutes = require('./automations');
const macroRoutes = require('./macros');
const contactRoutes = require('./contacts');
const viewRoutes = require('./views');
const searchRoutes = require('./search');
const customAttributeRoutes = require('./customAttributes');
const webhookRoutes = require('./webhooks');
const notificationRoutes = require('./notifications');
const aiRoutes = require('./ai');
const mediaRoutes = require('./media');
const settingRoutes = require('./settings');
const oidcRoutes = require('./oidc');
const activityLogRoutes = require('./activityLogs');
const configRoutes = require('./config');
const draftRoutes = require('./drafts');
const classifierRoutes = require('./classifier');
const routingRuleRoutes = require('./routingRules');
const oauthRoutes = require('./oauth');

const router = express.Router();

// Public routes
router.use('/auth', authRoutes);
router.use('/config', configRoutes);
router.use('/oidc', oidcRoutes);

// All routes below require authentication
router.use(auth);
router.use(loadUser);

// Core
router.use('/conversations', conversationRoutes);
router.use('/messages', messageRoutes);
router.use('/drafts', draftRoutes);
router.use('/contacts', contactRoutes);
router.use('/search', searchRoutes);
router.use('/notifications', notificationRoutes);
router.use('/media', mediaRoutes);
router.use('/ai', aiRoutes);

// Agent-facing
router.use('/agents', agentRoutes);
router.use('/teams', teamRoutes);
router.use('/tags', tagRoutes);
router.use('/statuses', statusRoutes);
router.use('/priorities', priorityRoutes);
router.use('/inboxes', inboxRoutes);
router.use('/macros', macroRoutes);
router.use('/views', viewRoutes);
router.use('/custom-attributes', customAttributeRoutes);

// Admin
router.use('/roles', roleRoutes);
router.use('/templates', templateRoutes);
router.use('/automations', automationRoutes);
router.use('/webhooks', webhookRoutes);
router.use('/settings', settingRoutes);
router.use('/activity-logs', activityLogRoutes);

// Email Classifier & OAuth
router.use('/classifier', classifierRoutes);
router.use('/routing-rules', routingRuleRoutes);
router.use('/oauth', oauthRoutes);

module.exports = router;
