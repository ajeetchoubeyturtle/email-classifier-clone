const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, paginated, error } = require('../utils/envelope');
const { getIO } = require('../websocket/hub');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/conversations
router.get('/', async (req, res) => {
  try {
    const filters = {};
    if (!req.userPermissions) {
      const db = getDB();
      const roles = await db('user_roles')
        .join('roles', 'roles.id', 'user_roles.role_id')
        .where('user_roles.user_id', req.session.userId)
        .select('roles.permissions');

      const permissions = new Set();
      roles.forEach((role) => {
        if (role.permissions) {
          role.permissions.forEach((permission) => permissions.add(permission));
        }
      });
      req.userPermissions = permissions;
    }

    if (!req.userPermissions.has('conversations:read_all')) {
      filters.assigned_user_id = req.session.userId;
    }

    return await listConversations(req, res, filters);
  } catch (err) {
    logger.error('List conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// GET /api/v1/conversations/all
router.get('/all', perm('conversations:read_all'), async (req, res) => {
  try {
    return await listConversations(req, res, {});
  } catch (err) {
    logger.error('List all conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// GET /api/v1/conversations/assigned
router.get('/assigned', async (req, res) => {
  try {
    return await listConversations(req, res, { assigned_user_id: req.session.userId });
  } catch (err) {
    logger.error('List assigned conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// GET /api/v1/conversations/unassigned
router.get('/unassigned', async (req, res) => {
  try {
    return await listConversations(req, res, { assigned_user_id: null });
  } catch (err) {
    logger.error('List unassigned conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// GET /api/v1/conversations/mentions
router.get('/mentions', async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 20;

    const mentionedConvIds = db('conversation_mentions')
      .where({ mentioned_user_id: req.session.userId })
      .distinct('conversation_id');

    const query = buildConversationQuery(db).whereIn('c.id', mentionedConvIds);

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
    const conversations = await query
      .orderBy('c.last_message_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, conversations, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List mentioned conversations error:', err);
    return error(res, 'Failed to list conversations', 500);
  }
});

// GET /api/v1/conversations/:uuid
router.get('/:uuid', async (req, res) => {
  try {
    // Validate UUID format to prevent non-UUID paths from matching
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(req.params.uuid)) {
      return error(res, 'Invalid conversation ID', 400);
    }

    const db = getDB();
    const conversation = await buildConversationQuery(db)
      .where('c.uuid', req.params.uuid)
      .first();

    if (!conversation) return error(res, 'Conversation not found', 404);

    // Get tags
    conversation.tags = await db('conversation_tags')
      .join('tags', 'tags.id', 'conversation_tags.tag_id')
      .where('conversation_tags.conversation_id', conversation.id)
      .select('tags.id', 'tags.name', 'tags.color');

    // Get participants
    conversation.participants = await db('conversation_participants')
      .join('users', 'users.id', 'conversation_participants.user_id')
      .where('conversation_participants.conversation_id', conversation.id)
      .select('users.id', 'users.first_name', 'users.last_name', 'users.avatar_url');

    return success(res, conversation);
  } catch (err) {
    logger.error('Get conversation error:', err);
    return error(res, 'Failed to get conversation', 500);
  }
});

// POST /api/v1/conversations — Create conversation
router.post('/', perm('conversations:write'), async (req, res) => {
  try {
    const schema = z.object({
      subject: z.string().min(1).max(500),
      content: z.string().min(1),
      inbox_id: z.number().int().positive(),
      contact_id: z.number().int().positive().optional(),
      contact_email: z.string().email().optional(),
      contact_name: z.string().optional(),
      status_id: z.number().int().positive().optional(),
      priority_id: z.number().int().positive().optional(),
      assigned_user_id: z.number().int().positive().optional(),
      assigned_team_id: z.number().int().positive().optional(),
      tag_ids: z.array(z.number().int().positive()).optional(),
    });

    const data = schema.parse(req.body);
    const db = getDB();

    // Get default status if not provided
    let statusId = data.status_id;
    if (!statusId) {
      const defaultStatus = await db('conversation_statuses').where({ is_default: true }).first();
      statusId = defaultStatus ? defaultStatus.id : 1;
    }

    // Find or create contact
    let contactId = data.contact_id;
    if (!contactId && data.contact_email) {
      let contact = await db('users').where({ email: data.contact_email, user_type: 'contact' }).first();
      if (!contact) {
        const [newContact] = await db('users').insert({
          user_type: 'contact',
          email: data.contact_email,
          first_name: data.contact_name || data.contact_email.split('@')[0],
          last_name: '',
        }).returning('*');
        contact = newContact;
      }
      contactId = contact.id;
    }

    // Generate reference number
    const lastConv = await db('conversations').orderBy('reference_number', 'desc').first();
    const referenceNumber = lastConv ? lastConv.reference_number + 1 : 1001;

    // Create conversation
    const [conversation] = await db('conversations').insert({
      subject: data.subject,
      status_id: statusId,
      priority_id: data.priority_id,
      inbox_id: data.inbox_id,
      contact_id: contactId,
      assigned_user_id: data.assigned_user_id,
      assigned_team_id: data.assigned_team_id,
      reference_number: referenceNumber,
      last_message_at: new Date(),
      message_count: 1,
    }).returning('*');

    // Create the first message
    await db('conversation_messages').insert({
      conversation_id: conversation.id,
      type: 'outgoing',
      status: 'sent',
      content: data.content,
      content_text: data.content.replace(/<[^>]*>/g, ''),
      sender_id: req.session.userId,
      sender_type: 'agent',
    });

    // Set tags
    if (data.tag_ids && data.tag_ids.length > 0) {
      await db('conversation_tags').insert(
        data.tag_ids.map(tagId => ({ conversation_id: conversation.id, tag_id: tagId }))
      );
    }

    // Add creator as participant
    await db('conversation_participants').insert({
      conversation_id: conversation.id,
      user_id: req.session.userId,
    });

    // Emit WebSocket event
    try {
      const io = getIO();
      io.emit('conversation:created', { conversation_uuid: conversation.uuid });
    } catch (e) { /* WebSocket not ready */ }

    return created(res, { uuid: conversation.uuid, reference_number: referenceNumber });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create conversation error:', err);
    return error(res, 'Failed to create conversation', 500);
  }
});

// PUT /api/v1/conversations/:uuid/status
router.put('/:uuid/status', perm('conversations:update_status'), async (req, res) => {
  try {
    const { status_id } = req.body;
    const db = getDB();

    const conversation = await db('conversations').where({ uuid: req.params.uuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    const oldStatusId = conversation.status_id;
    await db('conversations').where({ id: conversation.id }).update({
      status_id,
      updated_at: new Date(),
    });

    // Activity message
    const oldStatus = await db('conversation_statuses').where({ id: oldStatusId }).first();
    const newStatus = await db('conversation_statuses').where({ id: status_id }).first();

    await db('conversation_messages').insert({
      conversation_id: conversation.id,
      type: 'activity',
      status: 'sent',
      content: `Status changed from "${oldStatus?.name}" to "${newStatus?.name}"`,
      sender_id: req.session.userId,
      sender_type: 'agent',
    });

    try {
      const io = getIO();
      io.emit('conversation:updated', { conversation_uuid: req.params.uuid, field: 'status', value: status_id });
    } catch (e) { /* */ }

    return success(res, { message: 'Status updated' });
  } catch (err) {
    logger.error('Update status error:', err);
    return error(res, 'Failed to update status', 500);
  }
});

// PUT /api/v1/conversations/:uuid/priority
router.put('/:uuid/priority', perm('conversations:update_priority'), async (req, res) => {
  try {
    const { priority_id } = req.body;
    const db = getDB();

    const conversation = await db('conversations').where({ uuid: req.params.uuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    await db('conversations').where({ id: conversation.id }).update({
      priority_id,
      updated_at: new Date(),
    });

    await db('conversation_messages').insert({
      conversation_id: conversation.id,
      type: 'activity',
      status: 'sent',
      content: `Priority updated`,
      sender_id: req.session.userId,
      sender_type: 'agent',
    });

    try {
      const io = getIO();
      io.emit('conversation:updated', { conversation_uuid: req.params.uuid, field: 'priority', value: priority_id });
    } catch (e) { /* */ }

    return success(res, { message: 'Priority updated' });
  } catch (err) {
    logger.error('Update priority error:', err);
    return error(res, 'Failed to update priority', 500);
  }
});

// PUT /api/v1/conversations/:uuid/assignee
router.put('/:uuid/assignee', perm('conversations:update_assignee'), async (req, res) => {
  try {
    const { assigned_user_id, assigned_team_id } = req.body;
    const db = getDB();

    const conversation = await db('conversations').where({ uuid: req.params.uuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    const updates = { updated_at: new Date() };
    if (assigned_user_id !== undefined) updates.assigned_user_id = assigned_user_id || null;
    if (assigned_team_id !== undefined) updates.assigned_team_id = assigned_team_id || null;

    await db('conversations').where({ id: conversation.id }).update(updates);

    // Activity log
    let activityMsg = '';
    if (assigned_user_id) {
      const agent = await db('users').where({ id: assigned_user_id }).first();
      activityMsg = `Assigned to ${agent?.first_name} ${agent?.last_name}`;
      // Add notification
      await db('user_notifications').insert({
        user_id: assigned_user_id,
        type: 'assignment',
        title: `Conversation #${conversation.reference_number} assigned to you`,
        content: conversation.subject,
        meta: JSON.stringify({ conversation_uuid: conversation.uuid }),
      });
    } else if (assigned_user_id === null) {
      activityMsg = 'Unassigned from agent';
    }
    if (assigned_team_id) {
      const team = await db('teams').where({ id: assigned_team_id }).first();
      activityMsg += activityMsg ? ` and team "${team?.name}"` : `Assigned to team "${team?.name}"`;
    }

    if (activityMsg) {
      await db('conversation_messages').insert({
        conversation_id: conversation.id,
        type: 'activity',
        status: 'sent',
        content: activityMsg,
        sender_id: req.session.userId,
        sender_type: 'agent',
      });
    }

    try {
      const io = getIO();
      io.emit('conversation:updated', { conversation_uuid: req.params.uuid, field: 'assignee' });
    } catch (e) { /* */ }

    return success(res, { message: 'Assignee updated' });
  } catch (err) {
    logger.error('Update assignee error:', err);
    return error(res, 'Failed to update assignee', 500);
  }
});

// PUT /api/v1/conversations/:uuid/tags
router.put('/:uuid/tags', perm('conversations:update_tags'), async (req, res) => {
  try {
    const { tag_ids } = req.body;
    const db = getDB();

    const conversation = await db('conversations').where({ uuid: req.params.uuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    await db('conversation_tags').where({ conversation_id: conversation.id }).delete();
    if (tag_ids && tag_ids.length > 0) {
      await db('conversation_tags').insert(
        tag_ids.map(tagId => ({ conversation_id: conversation.id, tag_id: tagId }))
      );
    }

    await db('conversations').where({ id: conversation.id }).update({ updated_at: new Date() });

    try {
      const io = getIO();
      io.emit('conversation:updated', { conversation_uuid: req.params.uuid, field: 'tags' });
    } catch (e) { /* */ }

    return success(res, { message: 'Tags updated' });
  } catch (err) {
    logger.error('Update tags error:', err);
    return error(res, 'Failed to update tags', 500);
  }
});

// PUT /api/v1/conversations/:uuid/custom-attributes
router.put('/:uuid/custom-attributes', async (req, res) => {
  try {
    const { custom_attributes } = req.body;
    const db = getDB();

    await db('conversations').where({ uuid: req.params.uuid }).update({
      custom_attributes: JSON.stringify(custom_attributes),
      updated_at: new Date(),
    });

    return success(res, { message: 'Custom attributes updated' });
  } catch (err) {
    logger.error('Update custom attributes error:', err);
    return error(res, 'Failed to update custom attributes', 500);
  }
});

// PUT /api/v1/conversations/:uuid/last-seen
router.put('/:uuid/last-seen', async (req, res) => {
  try {
    const db = getDB();
    const conversation = await db('conversations').where({ uuid: req.params.uuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    await db('conversation_last_seen')
      .insert({
        conversation_id: conversation.id,
        user_id: req.session.userId,
        last_seen_at: new Date(),
      })
      .onConflict(['conversation_id', 'user_id'])
      .merge({ last_seen_at: new Date() });

    return success(res);
  } catch (err) {
    logger.error('Update last seen error:', err);
    return error(res, 'Failed to update last seen', 500);
  }
});

// PUT /api/v1/conversations/:uuid/mark-unread
router.put('/:uuid/mark-unread', async (req, res) => {
  try {
    const db = getDB();
    const conversation = await db('conversations').where({ uuid: req.params.uuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    await db('conversation_last_seen')
      .where({ conversation_id: conversation.id, user_id: req.session.userId })
      .delete();

    return success(res);
  } catch (err) {
    logger.error('Mark unread error:', err);
    return error(res, 'Failed to mark unread', 500);
  }
});

// Helper: Build conversation query with joins
function buildConversationQuery(db) {
  return db('conversations as c')
    .leftJoin('conversation_statuses as cs', 'cs.id', 'c.status_id')
    .leftJoin('conversation_priorities as cp', 'cp.id', 'c.priority_id')
    .leftJoin('inboxes as i', 'i.id', 'c.inbox_id')
    .leftJoin('users as contact', 'contact.id', 'c.contact_id')
    .leftJoin('users as assignee', 'assignee.id', 'c.assigned_user_id')
    .leftJoin('teams as t', 't.id', 'c.assigned_team_id')
    .select(
      'c.id', 'c.uuid', 'c.reference_number', 'c.subject',
      'c.status_id', 'cs.name as status_name', 'cs.color as status_color',
      'c.priority_id', 'cp.name as priority_name', 'cp.color as priority_color',
      'c.inbox_id', 'i.name as inbox_name', 'i.channel as inbox_channel',
      'c.contact_id',
      'contact.first_name as contact_first_name',
      'contact.last_name as contact_last_name',
      'contact.email as contact_email',
      'contact.avatar_url as contact_avatar_url',
      'c.assigned_user_id',
      'assignee.first_name as assignee_first_name',
      'assignee.last_name as assignee_last_name',
      'assignee.avatar_url as assignee_avatar_url',
      'c.assigned_team_id', 't.name as team_name',
      'c.last_message_preview', 'c.last_message_at',
      'c.first_reply_at', 'c.snoozed_until',
      'c.message_count', 'c.custom_attributes', 'c.meta',
      'c.created_at', 'c.updated_at'
    );
}

// Helper: List conversations with filters
async function listConversations(req, res, baseFilters) {
  const db = getDB();
  const page = parseInt(req.query.page) || 1;
  const perPage = parseInt(req.query.per_page) || 20;

  const query = buildConversationQuery(db);

  // Apply base filters
  Object.entries(baseFilters).forEach(([key, value]) => {
    if (value === null) {
      query.whereNull(`c.${key}`);
    } else {
      query.where(`c.${key}`, value);
    }
  });

  // Apply query filters
  if (req.query.status_id) query.where('c.status_id', req.query.status_id);
  if (req.query.priority_id) query.where('c.priority_id', req.query.priority_id);
  if (req.query.inbox_id) query.where('c.inbox_id', req.query.inbox_id);
  if (req.query.assigned_team_id) query.where('c.assigned_team_id', req.query.assigned_team_id);

  // Tag filter
  if (req.query.tag_id) {
    query.whereIn('c.id',
      db('conversation_tags').where('tag_id', req.query.tag_id).select('conversation_id')
    );
  }

  const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
  const conversations = await query
    .orderBy('c.last_message_at', 'desc')
    .offset((page - 1) * perPage)
    .limit(perPage);

  // Attach tags to each conversation
  if (conversations.length > 0) {
    const convIds = conversations.map(c => c.id);
    const allTags = await db('conversation_tags')
      .join('tags', 'tags.id', 'conversation_tags.tag_id')
      .whereIn('conversation_tags.conversation_id', convIds)
      .select('conversation_tags.conversation_id', 'tags.id', 'tags.name', 'tags.color');

    conversations.forEach(conv => {
      conv.tags = allTags.filter(t => t.conversation_id === conv.id);
    });
  }

  return paginated(res, conversations, parseInt(total.count), page, perPage);
}

module.exports = router;
