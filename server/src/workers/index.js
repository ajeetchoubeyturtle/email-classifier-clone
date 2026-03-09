const { Queue, Worker } = require('bullmq');
const { getRedis } = require('../config/redis');
const { getDB } = require('../database/connection');
const emailService = require('../services/emailService');
const { getClassifierService } = require('../services/classifierService');
const { emitConversationUpdate, emitNewConversation, emitNotification } = require('../websocket/hub');
const logger = require('../config/logger');

// ─── Queue definitions ─────────────────────────────────────

let emailSendQueue, emailPollQueue, automationQueue, webhookQueue, scheduledQueue, classificationQueue;

/**
 * Initialize all BullMQ queues and workers
 */
function initWorkers() {
  const connection = getRedis();

  // ─── Queues ───────────────────────────────────────────────
  emailSendQueue = new Queue('emailSend', { connection });
  emailPollQueue = new Queue('emailPoll', { connection });
  automationQueue = new Queue('automation', { connection });
  webhookQueue = new Queue('webhook', { connection });
  scheduledQueue = new Queue('scheduled', { connection });
  classificationQueue = new Queue('classification', { connection });

  // ─── Email Send Worker ────────────────────────────────────
  const emailSendWorker = new Worker('emailSend', async (job) => {
    const { messageId } = job.data;
    logger.info(`Processing email send for message ${messageId}`);
    await emailService.sendConversationReply(messageId);
  }, {
    connection,
    concurrency: 5,
    limiter: { max: 20, duration: 1000 },
  });

  emailSendWorker.on('completed', (job) => {
    logger.info(`Email send completed: job ${job.id}`);
  });

  emailSendWorker.on('failed', (job, err) => {
    logger.error(`Email send failed: job ${job?.id}`, err);
  });

  // ─── Email Poll Worker ────────────────────────────────────
  const emailPollWorker = new Worker('emailPoll', async (job) => {
    const { inboxId } = job.data;
    logger.info(`Polling inbox ${inboxId} for new emails`);
    await emailService.pollInbox(inboxId);
  }, {
    connection,
    concurrency: 3,
  });

  emailPollWorker.on('failed', (job, err) => {
    logger.error(`Email poll failed: inbox ${job?.data?.inboxId}`, err);
  });

  // ─── Automation Worker ────────────────────────────────────
  const automationWorker = new Worker('automation', async (job) => {
    const { conversationId, trigger } = job.data;
    await processAutomationRules(conversationId, trigger);
  }, {
    connection,
    concurrency: 10,
  });

  automationWorker.on('failed', (job, err) => {
    logger.error(`Automation failed for conversation ${job?.data?.conversationId}:`, err);
  });

  // ─── Webhook Worker ───────────────────────────────────────
  const webhookWorker = new Worker('webhook', async (job) => {
    const { webhookId, event, payload } = job.data;
    await dispatchWebhook(webhookId, event, payload);
  }, {
    connection,
    concurrency: 10,
    limiter: { max: 50, duration: 1000 },
  });

  webhookWorker.on('failed', (job, err) => {
    logger.error(`Webhook dispatch failed: ${job?.data?.webhookId}`, err);
  });

  // ─── Scheduled Tasks Worker ───────────────────────────────
  const scheduledWorker = new Worker('scheduled', async (job) => {
    switch (job.data.task) {
      case 'unsnooze':
        await processUnsnooze();
        break;
      case 'cleanup_drafts':
        await cleanupDrafts();
        break;
      case 'cleanup_media':
        await cleanupMedia();
        break;
      case 'poll_all_inboxes':
        await pollAllInboxes();
        break;
      default:
        logger.warn(`Unknown scheduled task: ${job.data.task}`);
    }
  }, { connection });

  scheduledWorker.on('failed', (job, err) => {
    logger.error(`Scheduled task ${job?.data?.task} failed:`, err);
  });

  // ─── Classification Worker ────────────────────────────────
  const classificationWorker = new Worker('classification', async (job) => {
    const { batchSize } = job.data;
    const classifier = getClassifierService();
    await classifier.processBatch(batchSize || 10);
  }, {
    connection,
    concurrency: 1,
  });

  classificationWorker.on('failed', (job, err) => {
    logger.error('Classification worker failed:', err);
  });

  // ─── Recurring jobs ───────────────────────────────────────
  setupRecurringJobs();

  logger.info('BullMQ workers initialized');
}

/**
 * Set up recurring scheduled jobs
 */
async function setupRecurringJobs() {
  // Poll all inboxes every 2 minutes
  await scheduledQueue.upsertJobScheduler('poll-inboxes', {
    every: 2 * 60 * 1000,
  }, {
    data: { task: 'poll_all_inboxes' },
  });

  // Unsnooze conversations every minute
  await scheduledQueue.upsertJobScheduler('unsnooze', {
    every: 60 * 1000,
  }, {
    data: { task: 'unsnooze' },
  });

  // Cleanup old drafts daily
  await scheduledQueue.upsertJobScheduler('cleanup-drafts', {
    every: 24 * 60 * 60 * 1000,
  }, {
    data: { task: 'cleanup_drafts' },
  });

  // Cleanup orphan media weekly
  await scheduledQueue.upsertJobScheduler('cleanup-media', {
    every: 7 * 24 * 60 * 60 * 1000,
  }, {
    data: { task: 'cleanup_media' },
  });

  // Process pending email classifications every 30 seconds
  await classificationQueue.upsertJobScheduler('classify-emails', {
    every: 30 * 1000,
  }, {
    data: { batchSize: 10 },
  });

  logger.info('Recurring jobs scheduled');
}

// ─── Task handlers ──────────────────────────────────────────

/**
 * Poll all enabled email inboxes
 */
async function pollAllInboxes() {
  const db = getDB();
  const inboxes = await db('inboxes')
    .where({ channel: 'email', is_active: true });

  for (const inbox of inboxes) {
    await emailPollQueue.add('poll', { inboxId: inbox.id }, {
      jobId: `poll-inbox-${inbox.id}`,
      removeOnComplete: true,
    });
  }
}

/**
 * Process automation rules for a conversation
 */
async function processAutomationRules(conversationId, trigger) {
  const db = getDB();

  const rules = await db('automation_rules')
    .where({ is_active: true })
    .orderBy('sort_order', 'asc');

  const conversation = await db('conversations')
    .where('id', conversationId)
    .first();

  if (!conversation) return;

  for (const rule of rules) {
    const { conditions, actions } = rule;
    if (!conditions || !actions) continue;

    // Check if trigger matches
    const ruleType = rule.type || 'on_create';
    if (trigger && ruleType !== trigger) continue;

    // Evaluate conditions
    const match = evaluateConditions(conversation, conditions);
    if (!match) continue;

    logger.info(`Automation rule "${rule.name}" matched conversation ${conversationId}`);

    // Execute actions
    for (const action of actions) {
      try {
        await executeAction(db, conversation, action);
      } catch (err) {
        logger.error(`Automation action failed: ${action.type}`, err);
      }
    }
  }
}

/**
 * Evaluate automation conditions
 */
function evaluateConditions(conversation, conditions) {
  const { match_type, items } = conditions;
  if (!items || items.length === 0) return true;

  const results = items.map((cond) => evaluateCondition(conversation, cond));

  if (match_type === 'all') return results.every(Boolean);
  if (match_type === 'any') return results.some(Boolean);
  return results.every(Boolean);
}

function evaluateCondition(conversation, condition) {
  const { field, operator, value } = condition;
  const actual = conversation[field];

  switch (operator) {
    case 'equals': return String(actual) === String(value);
    case 'not_equals': return String(actual) !== String(value);
    case 'contains': return String(actual || '').toLowerCase().includes(String(value).toLowerCase());
    case 'not_contains': return !String(actual || '').toLowerCase().includes(String(value).toLowerCase());
    case 'starts_with': return String(actual || '').toLowerCase().startsWith(String(value).toLowerCase());
    case 'ends_with': return String(actual || '').toLowerCase().endsWith(String(value).toLowerCase());
    case 'is_empty': return !actual || actual === '';
    case 'is_not_empty': return actual && actual !== '';
    default: return false;
  }
}

/**
 * Execute an automation action
 */
async function executeAction(db, conversation, action) {
  switch (action.type) {
    case 'assign_agent': {
      await db('conversations')
        .where('id', conversation.id)
        .update({ assigned_user_id: action.value, updated_at: db.fn.now() });
      emitConversationUpdate(conversation.uuid, { assigned_user_id: action.value });
      break;
    }

    case 'assign_team': {
      await db('conversations')
        .where('id', conversation.id)
        .update({ assigned_team_id: action.value, updated_at: db.fn.now() });
      emitConversationUpdate(conversation.uuid, { assigned_team_id: action.value });
      break;
    }

    case 'set_status': {
      await db('conversations')
        .where('id', conversation.id)
        .update({ status_id: action.value, updated_at: db.fn.now() });
      emitConversationUpdate(conversation.uuid, { status_id: action.value });
      break;
    }

    case 'set_priority': {
      await db('conversations')
        .where('id', conversation.id)
        .update({ priority_id: action.value, updated_at: db.fn.now() });
      emitConversationUpdate(conversation.uuid, { priority_id: action.value });
      break;
    }

    case 'add_tag': {
      const existing = await db('conversation_tags')
        .where({ conversation_id: conversation.id, tag_id: action.value })
        .first();
      if (!existing) {
        await db('conversation_tags').insert({
          conversation_id: conversation.id,
          tag_id: action.value,
        });
      }
      break;
    }

    case 'remove_tag': {
      await db('conversation_tags')
        .where({ conversation_id: conversation.id, tag_id: action.value })
        .del();
      break;
    }

    case 'send_notification': {
      if (conversation.assigned_user_id) {
        const [notification] = await db('user_notifications').insert({
          user_id: conversation.assigned_user_id,
          type: 'automation',
          title: action.title || 'Automation Notification',
          content: action.body || `Automation triggered on conversation #${conversation.reference_number}`,
          meta: { conversation_uuid: conversation.uuid },
        }).returning('*');

        emitNotification(conversation.assigned_user_id, notification);
      }
      break;
    }

    case 'add_note': {
      await db('conversation_messages').insert({
        conversation_id: conversation.id,
        type: 'activity',
        sender_type: 'system',
        content: action.value,
        content_text: action.value,
        status: 'sent',
        meta: { is_note: true },
      });
      break;
    }

    default:
      logger.warn(`Unknown automation action type: ${action.type}`);
  }
}

/**
 * Unsnooze conversations whose snooze time has passed
 */
async function processUnsnooze() {
  const db = getDB();

  const snoozedStatus = await db('conversation_statuses')
    .where('name', 'Snoozed')
    .first();

  if (!snoozedStatus) return;

  const openStatus = await db('conversation_statuses')
    .where('name', 'Open')
    .first();

  if (!openStatus) return;

  const conversations = await db('conversations')
    .where('status_id', snoozedStatus.id)
    .whereNotNull('snoozed_until')
    .where('snoozed_until', '<=', db.fn.now());

  for (const conv of conversations) {
    await db('conversations')
      .where('id', conv.id)
      .update({
        status_id: openStatus.id,
        snoozed_until: null,
        updated_at: db.fn.now(),
      });

    emitConversationUpdate(conv.uuid, {
      status_id: openStatus.id,
      snoozed_until: null,
    });

    // Add activity message
    await db('conversation_messages').insert({
      conversation_id: conv.id,
      type: 'activity',
      sender_type: 'system',
      content: 'Conversation unsnoozed automatically',
      content_text: 'Conversation unsnoozed automatically',
      status: 'sent',
    });

    logger.info(`Unsnoozed conversation ${conv.uuid}`);
  }
}

/**
 * Cleanup old drafts (older than 30 days)
 */
async function cleanupDrafts() {
  const db = getDB();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const deleted = await db('conversation_drafts')
    .where('updated_at', '<', thirtyDaysAgo)
    .del();

  if (deleted > 0) {
    logger.info(`Cleaned up ${deleted} old drafts`);
  }
}

/**
 * Cleanup orphan media (not referenced by any message, older than 24 hours)
 */
async function cleanupMedia() {
  const db = getDB();
  const fs = require('fs');
  const path = require('path');
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // Find media not referenced in any message
  const orphanMedia = await db('media')
    .where('created_at', '<', oneDayAgo)
    .whereNotExists(function () {
      this.select('*')
        .from('conversation_messages')
        .whereRaw(`meta->'attachment_ids' @> to_jsonb(media.id)`);
    })
    .limit(100);

  for (const media of orphanMedia) {
    // Delete file from filesystem
    if (media.provider === 'filesystem' && media.storage_key) {
      const uploadDir = process.env.UPLOAD_DIR || './uploads';
      const filepath = path.join(uploadDir, media.storage_key);
      try {
        await fs.promises.unlink(filepath);
      } catch (err) {
        // File might already be deleted
      }
    }

    await db('media').where('id', media.id).del();
  }

  if (orphanMedia.length > 0) {
    logger.info(`Cleaned up ${orphanMedia.length} orphan media files`);
  }
}

/**
 * Dispatch a webhook event to all matching webhooks
 */
async function dispatchWebhook(webhookId, event, payload) {
  const db = getDB();
  const axios = require('axios');

  const webhook = await db('webhooks').where('id', webhookId).first();
  if (!webhook || !webhook.is_active) return;

  const crypto = require('crypto');
  const body = JSON.stringify({
    event,
    payload,
    timestamp: new Date().toISOString(),
  });

  // Create HMAC signature
  const signature = crypto
    .createHmac('sha256', webhook.secret || '')
    .update(body)
    .digest('hex');

  try {
    const response = await axios.post(webhook.url, body, {
      headers: {
        'Content-Type': 'application/json',
        'X-LibreDesk-Event': event,
        'X-LibreDesk-Signature': `sha256=${signature}`,
      },
      timeout: 10000,
    });

    // Update last triggered
    await db('webhooks')
      .where('id', webhookId)
      .update({
        last_triggered_at: db.fn.now(),
        meta: db.raw(`COALESCE(meta, '{}'::jsonb) || ?::jsonb`, [
          JSON.stringify({ last_status: response.status }),
        ]),
      });
  } catch (err) {
    logger.error(`Webhook ${webhookId} dispatch failed:`, err.message);

    // Record failure
    await db('webhooks')
      .where('id', webhookId)
      .update({
        meta: db.raw(`COALESCE(meta, '{}'::jsonb) || ?::jsonb`, [
          JSON.stringify({
            last_error: err.message,
            last_error_at: new Date().toISOString(),
          }),
        ]),
      });

    throw err;
  }
}

/**
 * Queue an email send job
 */
function queueEmailSend(messageId) {
  if (!emailSendQueue) return;
  return emailSendQueue.add('send', { messageId }, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  });
}

/**
 * Queue automation processing
 */
function queueAutomation(conversationId, trigger = 'on_create') {
  if (!automationQueue) return;
  return automationQueue.add('process', { conversationId, trigger }, {
    removeOnComplete: true,
  });
}

/**
 * Queue webhook dispatch to all matching webhooks for an event
 */
async function queueWebhookEvent(event, payload) {
  if (!webhookQueue) return;

  const db = getDB();
  const webhooks = await db('webhooks')
    .where('is_active', true)
    .whereRaw(`events @> ?`, [JSON.stringify([event])]);

  for (const webhook of webhooks) {
    await webhookQueue.add('dispatch', {
      webhookId: webhook.id,
      event,
      payload,
    }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: 100,
    });
  }
}

module.exports = {
  initWorkers,
  queueEmailSend,
  queueAutomation,
  queueWebhookEvent,
};
