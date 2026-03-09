/**
 * Email Classification Routes
 *
 * Handles:
 * - POST   /classify/:uuid          – Classify a conversation (call A100 API)
 * - GET    /classify/:uuid          – Get classification action for a conversation
 * - PUT    /classify/:uuid/action   – Record human decision (accept/reject/override)
 * - POST   /classify/generate-reply – Generate AI reply suggestion
 * - POST   /webhook/email           – Receive email webhook events
 * - GET    /webhook/events          – List recent webhook events
 */
const express = require('express');
const { getDB } = require('../database/connection');
const { getClassifierService } = require('../services/classifierService');
const { perm } = require('../middleware/auth');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// ─── Classify a conversation ─────────────────────────────
// POST /api/v1/classifier/classify/:uuid
router.post('/classify/:uuid', async (req, res) => {
  try {
    const db = getDB();
    const { uuid } = req.params;
    const { subject, body, from_email } = req.body;

    // Get conversation ID from UUID
    const conv = await db('conversations').where({ uuid }).first();
    if (!conv) return error(res, 'Conversation not found', 404);

    const classifier = getClassifierService();

    // Call the A100 classifier
    const apiResponse = await classifier.callClassifierAPI(
      subject || conv.subject || '',
      body || ''
    );

    // Save/upsert the classification action for this conversation
    const action = await classifier.upsertClassificationAction(conv.id, apiResponse);

    return success(res, action);
  } catch (err) {
    logger.error('Classify conversation error:', err);
    return error(res, err.message || 'Classification failed', err.status || 500);
  }
});

// ─── Get classification for a conversation ──────────────
// GET /api/v1/classifier/classify/:uuid
router.get('/classify/:uuid', async (req, res) => {
  try {
    const db = getDB();
    const { uuid } = req.params;

    const conv = await db('conversations').where({ uuid }).first();
    if (!conv) return error(res, 'Conversation not found', 404);

    const classifier = getClassifierService();
    const action = await classifier.getClassificationAction(conv.id);
    if (!action) return error(res, 'No classification found', 404);

    return success(res, action);
  } catch (err) {
    logger.error('Get classification error:', err);
    return error(res, 'Failed to get classification', 500);
  }
});

// ─── Record human decision ──────────────────────────────
// PUT /api/v1/classifier/classify/:uuid/action
router.put('/classify/:uuid/action', async (req, res) => {
  try {
    const db = getDB();
    const { uuid } = req.params;
    const { action: decision, override_team_id } = req.body;

    if (!['accepted', 'rejected', 'overridden'].includes(decision)) {
      return error(res, 'Invalid action. Must be: accepted, rejected, or overridden', 400);
    }

    if (decision === 'overridden' && !override_team_id) {
      return error(res, 'override_team_id is required for overridden action', 400);
    }

    const conv = await db('conversations').where({ uuid }).first();
    if (!conv) return error(res, 'Conversation not found', 404);

    const classifier = getClassifierService();
    const result = await classifier.recordClassificationDecision(
      conv.id,
      req.user.id,
      decision,
      override_team_id || null
    );

    return success(res, result);
  } catch (err) {
    logger.error('Classification action error:', err);
    return error(res, 'Failed to record classification action', 500);
  }
});

// ─── Generate AI reply suggestion ───────────────────────
// POST /api/v1/classifier/generate-reply
router.post('/generate-reply', async (req, res) => {
  try {
    const { email_subject, email_body } = req.body;
    if (!email_subject && !email_body) {
      return error(res, 'email_subject or email_body is required', 400);
    }

    const classifier = getClassifierService();
    const reply = await classifier.generateReply(email_subject || '', email_body || '');

    return success(res, { reply });
  } catch (err) {
    logger.error('Generate reply error:', err);
    return error(res, err.message || 'Failed to generate reply', 500);
  }
});

// ─── Webhook endpoint for incoming emails ───────────────
// POST /api/v1/classifier/webhook/email
router.post('/webhook/email', async (req, res) => {
  try {
    const { external_id, subject, body, from_address, to_address, meta } = req.body;

    if (!external_id || !subject) {
      return error(res, 'external_id and subject are required', 400);
    }

    const classifier = getClassifierService();
    const event = await classifier.createWebhookEvent({
      external_id,
      subject,
      body: body || '',
      from_address: from_address || '',
      to_address: to_address || '',
      meta,
    });

    return created(res, event);
  } catch (err) {
    if (err.status === 409) {
      return error(res, err.message, 409);
    }
    logger.error('Webhook email error:', err);
    return error(res, 'Failed to create webhook event', 500);
  }
});

// ─── List recent webhook events ─────────────────────────
// GET /api/v1/classifier/webhook/events
router.get('/webhook/events', perm('inboxes:read'), async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const offset = (page - 1) * limit;

    const events = await db('email_webhook_events')
      .orderBy('created_at', 'desc')
      .limit(limit)
      .offset(offset);

    const [{ count }] = await db('email_webhook_events').count('id as count');

    return success(res, { data: events, total: parseInt(count), page, limit });
  } catch (err) {
    logger.error('List webhook events error:', err);
    return error(res, 'Failed to list webhook events', 500);
  }
});

// ─── Get assignment history for a conversation ──────────
// GET /api/v1/classifier/assignments/:uuid
router.get('/assignments/:uuid', async (req, res) => {
  try {
    const db = getDB();
    const { uuid } = req.params;

    const conv = await db('conversations').where({ uuid }).first();
    if (!conv) return error(res, 'Conversation not found', 404);

    const classifier = getClassifierService();
    const history = await classifier.getAssignmentHistory(conv.id);

    return success(res, history);
  } catch (err) {
    logger.error('Get assignment history error:', err);
    return error(res, 'Failed to get assignment history', 500);
  }
});

module.exports = router;
