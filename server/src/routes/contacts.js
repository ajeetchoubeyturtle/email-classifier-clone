const express = require('express');
const { z } = require('zod');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, created, paginated, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/contacts
router.get('/', perm('contacts:read'), async (req, res) => {
  try {
    const db = getDB();
    const page = parseInt(req.query.page) || 1;
    const perPage = parseInt(req.query.per_page) || 20;

    const query = db('users').where({ user_type: 'contact' })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url',
              'phone', 'is_blocked', 'custom_attributes', 'created_at');

    if (req.query.search) {
      query.where(function() {
        this.whereILike('email', `%${req.query.search}%`)
          .orWhereILike('first_name', `%${req.query.search}%`)
          .orWhereILike('last_name', `%${req.query.search}%`);
      });
    }

    const total = await query.clone().clearSelect().count('* as count').first();
    const contacts = await query
      .orderBy('created_at', 'desc')
      .offset((page - 1) * perPage)
      .limit(perPage);

    return paginated(res, contacts, parseInt(total.count), page, perPage);
  } catch (err) {
    logger.error('List contacts error:', err);
    return error(res, 'Failed to list contacts', 500);
  }
});

// GET /api/v1/contacts/:id
router.get('/:id', perm('contacts:read'), async (req, res) => {
  try {
    const db = getDB();
    const contact = await db('users')
      .where({ id: req.params.id, user_type: 'contact' })
      .select('id', 'uuid', 'email', 'first_name', 'last_name', 'avatar_url',
              'phone', 'is_blocked', 'custom_attributes', 'created_at')
      .first();

    if (!contact) return error(res, 'Contact not found', 404);

    // Get channels
    contact.channels = await db('contact_channels')
      .join('inboxes', 'inboxes.id', 'contact_channels.inbox_id')
      .where('contact_channels.contact_id', contact.id)
      .select('contact_channels.id', 'contact_channels.identifier',
              'contact_channels.name', 'inboxes.name as inbox_name', 'inboxes.channel');

    // Get conversation count
    const convCount = await db('conversations')
      .where({ contact_id: contact.id }).count('* as count').first();
    contact.conversation_count = parseInt(convCount.count);

    return success(res, contact);
  } catch (err) {
    logger.error('Get contact error:', err);
    return error(res, 'Failed to get contact', 500);
  }
});

// POST /api/v1/contacts
router.post('/', perm('contacts:write'), async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      first_name: z.string().min(1).max(100),
      last_name: z.string().max(100).optional().default(''),
      phone: z.string().max(50).optional(),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const existing = await db('users').where({ email: data.email, user_type: 'contact' }).first();
    if (existing) return error(res, 'Contact with this email already exists', 409);

    const [contact] = await db('users').insert({
      user_type: 'contact',
      email: data.email,
      first_name: data.first_name,
      last_name: data.last_name,
      phone: data.phone || null,
    }).returning('*');

    return created(res, { id: contact.id, uuid: contact.uuid });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create contact error:', err);
    return error(res, 'Failed to create contact', 500);
  }
});

// PUT /api/v1/contacts/:id
router.put('/:id', perm('contacts:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    ['first_name', 'last_name', 'phone', 'custom_attributes'].forEach(f => {
      if (req.body[f] !== undefined) {
        updates[f] = f === 'custom_attributes' ? JSON.stringify(req.body[f]) : req.body[f];
      }
    });
    updates.updated_at = new Date();

    await db('users').where({ id: req.params.id, user_type: 'contact' }).update(updates);
    return success(res, { message: 'Contact updated' });
  } catch (err) {
    logger.error('Update contact error:', err);
    return error(res, 'Failed to update contact', 500);
  }
});

// PUT /api/v1/contacts/:id/block
router.put('/:id/block', perm('contacts:block'), async (req, res) => {
  try {
    const db = getDB();
    const { is_blocked } = req.body;
    await db('users').where({ id: req.params.id, user_type: 'contact' })
      .update({ is_blocked, updated_at: new Date() });
    return success(res, { message: is_blocked ? 'Contact blocked' : 'Contact unblocked' });
  } catch (err) {
    logger.error('Block contact error:', err);
    return error(res, 'Failed to update contact', 500);
  }
});

// DELETE /api/v1/contacts/:id
router.delete('/:id', perm('contacts:delete'), async (req, res) => {
  try {
    const db = getDB();
    await db('users').where({ id: req.params.id, user_type: 'contact' }).delete();
    return success(res, { message: 'Contact deleted' });
  } catch (err) {
    logger.error('Delete contact error:', err);
    return error(res, 'Failed to delete contact', 500);
  }
});

// ===================== CONTACT NOTES =====================
// GET /api/v1/contacts/:id/notes
router.get('/:id/notes', perm('contacts:read'), async (req, res) => {
  try {
    const db = getDB();
    const notes = await db('contact_notes')
      .join('users', 'users.id', 'contact_notes.user_id')
      .where('contact_notes.contact_id', req.params.id)
      .select('contact_notes.id', 'contact_notes.content', 'contact_notes.created_at',
              'users.first_name', 'users.last_name')
      .orderBy('contact_notes.created_at', 'desc');
    return success(res, notes);
  } catch (err) {
    logger.error('List contact notes error:', err);
    return error(res, 'Failed to list notes', 500);
  }
});

// POST /api/v1/contacts/:id/notes
router.post('/:id/notes', perm('contacts:write'), async (req, res) => {
  try {
    const { content } = z.object({ content: z.string().min(1) }).parse(req.body);
    const db = getDB();

    const [note] = await db('contact_notes').insert({
      contact_id: parseInt(req.params.id),
      user_id: req.session.userId,
      content,
    }).returning('*');

    return created(res, note);
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Create contact note error:', err);
    return error(res, 'Failed to create note', 500);
  }
});

// DELETE /api/v1/contacts/:id/notes/:noteId
router.delete('/:id/notes/:noteId', perm('contacts:write'), async (req, res) => {
  try {
    const db = getDB();
    await db('contact_notes').where({ id: req.params.noteId, contact_id: req.params.id }).delete();
    return success(res, { message: 'Note deleted' });
  } catch (err) {
    logger.error('Delete contact note error:', err);
    return error(res, 'Failed to delete note', 500);
  }
});

module.exports = router;
