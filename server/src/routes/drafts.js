const express = require('express');
const { getDB } = require('../database/connection');
const { success, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/conversations/:uuid/drafts
router.get('/:uuid/drafts', async (req, res) => {
  try {
    const db = getDB();
    const conversation = await db('conversations').where('uuid', req.params.uuid).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    const draft = await db('conversation_drafts')
      .where({ conversation_id: conversation.id, user_id: req.currentUser.id })
      .first();

    return success(res, draft || { content: '' });
  } catch (err) {
    logger.error('Get draft error:', err);
    return error(res, 'Failed to get draft', 500);
  }
});

// PUT /api/v1/conversations/:uuid/drafts
router.put('/:uuid/drafts', async (req, res) => {
  try {
    const db = getDB();
    const conversation = await db('conversations').where('uuid', req.params.uuid).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    const { content } = req.body;

    const existing = await db('conversation_drafts')
      .where({ conversation_id: conversation.id, user_id: req.currentUser.id })
      .first();

    if (existing) {
      await db('conversation_drafts')
        .where({ id: existing.id })
        .update({ content, updated_at: db.fn.now() });
    } else {
      await db('conversation_drafts').insert({
        conversation_id: conversation.id,
        user_id: req.currentUser.id,
        content,

      });
    }

    return success(res, { message: 'Draft saved' });
  } catch (err) {
    logger.error('Save draft error:', err);
    return error(res, 'Failed to save draft', 500);
  }
});

// DELETE /api/v1/conversations/:uuid/drafts
router.delete('/:uuid/drafts', async (req, res) => {
  try {
    const db = getDB();
    const conversation = await db('conversations').where('uuid', req.params.uuid).first();
    if (!conversation) return error(res, 'Conversation not found', 404);

    await db('conversation_drafts')
      .where({ conversation_id: conversation.id, user_id: req.currentUser.id })
      .del();

    return success(res, { message: 'Draft deleted' });
  } catch (err) {
    logger.error('Delete draft error:', err);
    return error(res, 'Failed to delete draft', 500);
  }
});

module.exports = router;
