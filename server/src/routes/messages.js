const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, paginated, error } = require('../utils/envelope');
const { getIO } = require('../websocket/hub');
const { processOutgoingMessage } = require('../services/emailService');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/conversations/:cuuid/messages
router.get('/:cuuid/messages', async (req, res) => {
  try {
    const db = getDB();
    const conversation = await db('conversations').where({ uuid: req.params.cuuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 50;

    const query = db('conversation_messages as m')
      .leftJoin('users as sender', 'sender.id', 'm.sender_id')
      .where('m.conversation_id', conversation.id)
      .select(
        'm.id', 'm.uuid', 'm.type', 'm.status', 'm.content',
        'm.is_private', 'm.sender_id', 'm.sender_type',
        'sender.first_name as sender_first_name',
        'sender.last_name as sender_last_name',
        'sender.avatar_url as sender_avatar_url',
        'sender.email as sender_email',
        'm.attachments', 'm.meta', 'm.created_at', 'm.updated_at'
      );

    const total = await query.clone().clearSelect().clearOrder().count('* as count').first();
    const messages = await query
      .orderBy('m.created_at', 'asc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, messages, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List messages error:', err);
    return error(res, 'Failed to list messages', 500);
  }
});

// GET /api/v1/conversations/:cuuid/messages/:uuid
router.get('/:cuuid/messages/:uuid', async (req, res) => {
  try {
    const db = getDB();
    const message = await db('conversation_messages as m')
      .leftJoin('users as sender', 'sender.id', 'm.sender_id')
      .where('m.uuid', req.params.uuid)
      .select(
        'm.id', 'm.uuid', 'm.type', 'm.status', 'm.content',
        'm.is_private', 'm.sender_id', 'm.sender_type',
        'sender.first_name as sender_first_name',
        'sender.last_name as sender_last_name',
        'sender.avatar_url as sender_avatar_url',
        'm.attachments', 'm.meta', 'm.created_at'
      )
      .first();

    if (!message) return error(res, 'Message not found', 404);
    return success(res, message);
  } catch (err) {
    logger.error('Get message error:', err);
    return error(res, 'Failed to get message', 500);
  }
});

// POST /api/v1/conversations/:cuuid/messages — Send message / private note
router.post('/:cuuid/messages', perm('messages:write'), async (req, res) => {
  try {
    const schema = z.object({
      content: z.string().min(1),
      is_private: z.boolean().optional().default(false),
      cc: z.array(z.string().email()).optional(),
      bcc: z.array(z.string().email()).optional(),
    });

    const data = schema.parse(req.body);
    const db = getDB();

    const conversation = await db('conversations').where({ uuid: req.params.cuuid }).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    // Check private note permission
    if (data.is_private) {
      const roles = await db('user_roles')
        .join('roles', 'roles.id', 'user_roles.role_id')
        .where('user_roles.user_id', req.session.userId)
        .select('roles.permissions');
      const perms = new Set();
      roles.forEach(r => r.permissions.forEach(p => perms.add(p)));
      if (!perms.has('messages:write_private')) {
        return error(res, 'No permission to write private notes', 403);
      }
    }

    const contentText = data.content.replace(/<[^>]*>/g, '');

    // Create message
    const [message] = await db('conversation_messages').insert({
      conversation_id: conversation.id,
      type: data.is_private ? 'outgoing' : 'outgoing',
      status: data.is_private ? 'sent' : 'pending',
      content: data.content,
      content_text: contentText,
      is_private: data.is_private,
      sender_id: req.session.userId,
      sender_type: 'agent',
      meta: JSON.stringify({ cc: data.cc || [], bcc: data.bcc || [] }),
    }).returning('*');

    // Update conversation
    const convUpdate = {
      last_message_preview: contentText.substring(0, 200),
      last_message_at: new Date(),
      message_count: conversation.message_count + 1,
      updated_at: new Date(),
    };

    // Set first reply time if not set
    if (!conversation.first_reply_at && !data.is_private) {
      convUpdate.first_reply_at = new Date();
    }

    await db('conversations').where({ id: conversation.id }).update(convUpdate);

    // Add sender as participant
    await db('conversation_participants')
      .insert({ conversation_id: conversation.id, user_id: req.session.userId })
      .onConflict(['conversation_id', 'user_id'])
      .ignore();

    // Extract and store mentions
    const mentionRegex = /data-mention-id="(\d+)"/g;
    let match;
    const mentionedUserIds = [];
    while ((match = mentionRegex.exec(data.content)) !== null) {
      mentionedUserIds.push(parseInt(match[1]));
    }

    if (mentionedUserIds.length > 0) {
      const mentions = mentionedUserIds.map(userId => ({
        conversation_id: conversation.id,
        message_id: message.id,
        mentioned_user_id: userId,
      }));
      await db('conversation_mentions').insert(mentions);

      // Create notifications for mentioned users
      const notifications = mentionedUserIds.map(userId => ({
        user_id: userId,
        type: 'mention',
        title: `You were mentioned in conversation #${conversation.reference_number}`,
        content: contentText.substring(0, 200),
        meta: JSON.stringify({ conversation_uuid: conversation.uuid, message_uuid: message.uuid }),
      }));
      await db('user_notifications').insert(notifications);
    }

    // If not private note, queue for email sending
    if (!data.is_private) {
      try {
        await processOutgoingMessage(message.id, conversation.id);
      } catch (emailErr) {
        logger.error('Failed to queue outgoing email:', emailErr);
        // Update message status to failed
        await db('conversation_messages').where({ id: message.id }).update({ status: 'failed' });
      }
    }

    // Delete draft
    await db('conversation_drafts')
      .where({ conversation_id: conversation.id, user_id: req.session.userId })
      .delete();

    // WebSocket notification
    try {
      const io = getIO();
      io.emit('message:created', {
        conversation_uuid: conversation.uuid,
        message_uuid: message.uuid,
        is_private: data.is_private,
      });
    } catch (e) { /* */ }

    return created(res, { uuid: message.uuid });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create message error:', err);
    return error(res, 'Failed to create message', 500);
  }
});

// PUT /api/v1/conversations/:cuuid/messages/:uuid/retry — Retry failed message
router.put('/:cuuid/messages/:uuid/retry', perm('messages:write'), async (req, res) => {
  try {
    const db = getDB();
    const message = await db('conversation_messages')
      .where({ uuid: req.params.uuid, status: 'failed' })
      .first();

    if (!message) return error(res, 'Message not found or not in failed state', 404);

    await db('conversation_messages').where({ id: message.id }).update({ status: 'pending' });

    try {
      await processOutgoingMessage(message.id, message.conversation_id);
    } catch (emailErr) {
      logger.error('Retry send failed:', emailErr);
      await db('conversation_messages').where({ id: message.id }).update({ status: 'failed' });
      return error(res, 'Retry failed', 500);
    }

    return success(res, { message: 'Message queued for retry' });
  } catch (err) {
    logger.error('Retry message error:', err);
    return error(res, 'Failed to retry message', 500);
  }
});

module.exports = router;
