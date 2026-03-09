/**
 * Email Classifier Service
 *
 * Manages email webhook events, classification results, routing rules,
 * and conversation classification actions (human-in-the-loop).
 *
 * Calls the external A100 classifier API for email classification
 * and a generate-reply endpoint for AI-suggested replies.
 */
const axios = require('axios');
const { getDB } = require('../database/connection');
const logger = require('../config/logger');

class EmailClassifierService {
  /**
   * @param {object} opts
   * @param {string} opts.classifierURL - e.g. http://20.20.20.205:8000/api/v1/classify
   * @param {string} [opts.classifierAPIKey] - X-API-Key header value
   */
  constructor(opts = {}) {
    this.classifierURL = opts.classifierURL || process.env.CLASSIFIER_API_URL || '';
    this.classifierAPIKey = opts.classifierAPIKey || process.env.CLASSIFIER_API_KEY || '';
    this.httpClient = axios.create({
      timeout: 60000,
      // Allow self-signed certs for internal A100 server
      httpsAgent: new (require('https').Agent)({ rejectUnauthorized: false }),
    });
  }

  // ─── Webhook Events ──────────────────────────────────────

  /**
   * Create a new webhook event (incoming email for classification).
   */
  async createWebhookEvent(payload) {
    const db = getDB();
    const { external_id, subject, body, from_address, to_address, meta } = payload;

    try {
      const [event] = await db('email_webhook_events')
        .insert({
          external_id,
          subject,
          body,
          from_address,
          to_address,
          meta: meta ? JSON.stringify(meta) : '{}',
        })
        .returning('*');
      return event;
    } catch (err) {
      if (err.code === '23505') {
        throw Object.assign(new Error('Event with this external_id already exists'), { status: 409 });
      }
      throw err;
    }
  }

  /**
   * Get a webhook event by external ID.
   */
  async getWebhookEventByExternalID(externalId) {
    const db = getDB();
    const event = await db('email_webhook_events').where({ external_id: externalId }).first();
    if (!event) throw Object.assign(new Error('Event not found'), { status: 404 });
    return event;
  }

  /**
   * Fetch pending events atomically (set status to in_progress).
   * @param {number} batchSize
   */
  async fetchPendingEvents(batchSize = 10) {
    const db = getDB();
    // Atomically pick up pending events using a sub-select with FOR UPDATE SKIP LOCKED
    const events = await db.raw(`
      UPDATE email_webhook_events
      SET status = 'classification_in_progress', picked_up_at = NOW(), updated_at = NOW()
      WHERE id IN (
        SELECT id FROM email_webhook_events
        WHERE status = 'classification_pending'
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ?
      )
      RETURNING *
    `, [batchSize]);
    return events.rows || [];
  }

  /**
   * Mark an event as failed.
   */
  async markEventFailed(eventId) {
    const db = getDB();
    await db('email_webhook_events')
      .where({ id: eventId })
      .update({ status: 'classification_failed', updated_at: new Date() });
  }

  // ─── Classification Results ──────────────────────────────

  /**
   * Save a classification result and link it to the event.
   */
  async saveClassificationResult(eventId, apiResponse) {
    const db = getDB();

    const [result] = await db('email_classification_results')
      .insert({
        email_event_id: eventId,
        event_label: apiResponse.classification?.event || '',
        confidence: apiResponse.classification?.confidence || 0,
        reasoning: apiResponse.classification?.reasoning || '',
        pd_numbers: apiResponse.entities?.pd_numbers || [],
        irn_numbers: apiResponse.entities?.irn_numbers || [],
        patent_numbers: apiResponse.entities?.patent_numbers || [],
        deadline: apiResponse.entities?.deadline || null,
        raw_response: JSON.stringify(apiResponse),
      })
      .returning('*');

    // Link classification to event and mark done
    await db('email_webhook_events')
      .where({ id: eventId })
      .update({
        classification_id: result.id,
        status: 'classification_done',
        updated_at: new Date(),
      });

    return result;
  }

  // ─── Routing Rules ───────────────────────────────────────

  /**
   * Get all routing rules.
   */
  async getAllRoutingRules() {
    const db = getDB();
    return db('email_routing_rules').orderBy('event_label', 'asc');
  }

  /**
   * Get a routing rule by event label.
   */
  async getRoutingRuleByLabel(label) {
    const db = getDB();
    return db('email_routing_rules')
      .where({ event_label: label, is_active: true })
      .first();
  }

  /**
   * Upsert a routing rule.
   */
  async upsertRoutingRule(rule) {
    const db = getDB();
    const [result] = await db.raw(`
      INSERT INTO email_routing_rules (event_label, display_name, team_id, priority_id, is_active, notes)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (event_label) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        team_id      = EXCLUDED.team_id,
        priority_id  = EXCLUDED.priority_id,
        is_active    = EXCLUDED.is_active,
        notes        = EXCLUDED.notes,
        updated_at   = NOW()
      RETURNING *
    `, [rule.event_label, rule.display_name, rule.team_id, rule.priority_id, rule.is_active ?? true, rule.notes || '']).then(r => [r.rows[0]]);
    return result;
  }

  /**
   * Delete a routing rule.
   */
  async deleteRoutingRule(id) {
    const db = getDB();
    await db('email_routing_rules').where({ id }).del();
  }

  // ─── Conversation Assignment Audit ───────────────────────

  /**
   * Record an assignment event.
   */
  async recordAssignment(conversationId, { assignedByUserId, assignedToUserId, assignedToTeamId, routingRuleId } = {}) {
    const db = getDB();
    await db('conversation_assignments').insert({
      conversation_id: conversationId,
      assigned_by_user_id: assignedByUserId || null,
      assigned_to_user_id: assignedToUserId || null,
      assigned_to_team_id: assignedToTeamId || null,
      routing_rule_id: routingRuleId || null,
    });
  }

  /**
   * Get assignment history for a conversation.
   */
  async getAssignmentHistory(conversationId) {
    const db = getDB();
    return db('conversation_assignments')
      .where({ conversation_id: conversationId })
      .orderBy('created_at', 'desc');
  }

  // ─── Classification Actions (Human-in-the-loop) ─────────

  /**
   * Upsert classification action (save AI result for a conversation).
   */
  async upsertClassificationAction(conversationId, apiResponse) {
    const db = getDB();
    const rawResponse = JSON.stringify(apiResponse);

    const [action] = await db.raw(`
      INSERT INTO conversation_classification_actions
        (conversation_id, suggested_team_name, event_label, confidence, reasoning, raw_response)
      VALUES (?, ?, ?, ?, ?, ?::jsonb)
      ON CONFLICT (conversation_id) DO UPDATE SET
        suggested_team_name = EXCLUDED.suggested_team_name,
        event_label         = EXCLUDED.event_label,
        confidence          = EXCLUDED.confidence,
        reasoning           = EXCLUDED.reasoning,
        raw_response        = EXCLUDED.raw_response,
        action              = NULL,
        override_team_id    = NULL,
        acted_by_user_id    = NULL,
        acted_at            = NULL,
        updated_at          = NOW()
      RETURNING *
    `, [
      conversationId,
      apiResponse.team_assignment?.team_name || '',
      apiResponse.classification?.event || '',
      apiResponse.classification?.confidence || 0,
      apiResponse.classification?.reasoning || '',
      rawResponse,
    ]).then(r => [r.rows[0]]);

    return action;
  }

  /**
   * Get classification action for a conversation.
   */
  async getClassificationAction(conversationId) {
    const db = getDB();
    return db('conversation_classification_actions')
      .where({ conversation_id: conversationId })
      .first();
  }

  /**
   * Record a human decision (accept/reject/override).
   */
  async recordClassificationDecision(conversationId, userId, action, overrideTeamId = null) {
    const db = getDB();
    const [result] = await db('conversation_classification_actions')
      .where({ conversation_id: conversationId })
      .update({
        action,
        override_team_id: overrideTeamId,
        acted_by_user_id: userId,
        acted_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');

    // If accepted or overridden, assign the conversation to the team
    if (action === 'accepted' || action === 'overridden') {
      let teamId = overrideTeamId;

      if (action === 'accepted' && !teamId && result.suggested_team_name) {
        // Look up team by name
        const team = await db('teams')
          .whereRaw('LOWER(name) = LOWER(?)', [result.suggested_team_name])
          .first();
        if (team) teamId = team.id;
      }

      if (teamId) {
        await db('conversations')
          .where({ id: conversationId })
          .update({ assigned_team_id: teamId, updated_at: new Date() });

        await this.recordAssignment(conversationId, {
          assignedByUserId: userId,
          assignedToTeamId: teamId,
        });
      }
    }

    return result;
  }

  // ─── Classifier API Calls ────────────────────────────────

  /**
   * Call the A100 classifier API with email subject and body.
   * @returns {object} ClassifierAPIResponse
   */
  async callClassifierAPI(subject, body) {
    if (!this.classifierURL) {
      throw new Error('Classifier API URL is not configured');
    }

    const headers = { 'Content-Type': 'application/json' };
    if (this.classifierAPIKey) {
      headers['X-API-Key'] = this.classifierAPIKey;
    }

    const resp = await this.httpClient.post(this.classifierURL, { subject, body }, { headers });

    if (resp.status !== 200) {
      throw new Error(`Classifier API returned ${resp.status}: ${JSON.stringify(resp.data)}`);
    }

    return resp.data;
  }

  /**
   * Call the A100 generate-reply endpoint.
   * @returns {string} suggested reply text
   */
  async generateReply(subject, body) {
    // Derive generate-reply URL from the classifier URL
    const genURL = this.classifierURL.replace(/\/classify$/, '/generate-reply');

    const headers = { 'Content-Type': 'application/json' };
    if (this.classifierAPIKey) {
      headers['X-API-Key'] = this.classifierAPIKey;
    }

    const resp = await this.httpClient.post(genURL, {
      email_subject: subject,
      email_body: body,
    }, { headers });

    if (resp.status !== 200) {
      throw new Error(`Generate-reply API returned ${resp.status}`);
    }

    return resp.data.reply || '';
  }

  // ─── Classification Worker Logic ─────────────────────────

  /**
   * Process a single event: classify → save result → apply routing.
   */
  async processEvent(event) {
    const db = getDB();

    try {
      // 1. Call classifier API
      const apiResponse = await this.callClassifierAPI(event.subject, event.body);

      // 2. Save classification result
      const result = await this.saveClassificationResult(event.id, apiResponse);

      logger.info('Classification done', {
        event_id: event.id,
        label: apiResponse.classification?.event,
        confidence: apiResponse.classification?.confidence,
        team: apiResponse.team_assignment?.team_name,
      });

      // 3. Apply routing rule (if one exists)
      const rule = await this.getRoutingRuleByLabel(apiResponse.classification?.event);
      if (rule && rule.team_id) {
        // Find conversation by source_id (Message-ID header)
        const convRow = await db('conversation_messages')
          .join('conversations', 'conversations.id', 'conversation_messages.conversation_id')
          .where('conversation_messages.source_id', event.external_id)
          .select('conversations.id', 'conversations.uuid', 'conversations.assigned_team_id')
          .first();

        if (convRow) {
          await db('conversations')
            .where({ id: convRow.id })
            .update({ assigned_team_id: rule.team_id, updated_at: new Date() });

          await this.recordAssignment(convRow.id, {
            assignedToTeamId: rule.team_id,
            routingRuleId: rule.id,
          });

          logger.info('Conversation assigned to team', {
            conversation_uuid: convRow.uuid,
            team_id: rule.team_id,
            rule_id: rule.id,
          });
        }
      }
    } catch (err) {
      logger.error('Classification failed', { event_id: event.id, error: err.message });
      await this.markEventFailed(event.id);
    }
  }

  /**
   * Process a batch of pending events.
   */
  async processBatch(batchSize = 10) {
    const events = await this.fetchPendingEvents(batchSize);
    if (events.length === 0) return;

    logger.info(`Processing ${events.length} pending classification events`);

    // Process concurrently
    await Promise.allSettled(
      events.map(event => this.processEvent(event))
    );
  }
}

// Singleton
let _instance = null;

function getClassifierService(opts) {
  if (!_instance) {
    _instance = new EmailClassifierService(opts);
  }
  return _instance;
}

module.exports = {
  EmailClassifierService,
  getClassifierService,
};
