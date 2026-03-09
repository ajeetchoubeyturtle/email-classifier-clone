const express = require('express');
const { z } = require('zod');
const axios = require('axios');
const { getDB } = require('../database/connection');
const { perm } = require('../middleware/auth');
const { success, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// GET /api/v1/ai/prompts
router.get('/prompts', perm('ai:use'), async (req, res) => {
  try {
    const db = getDB();
    const prompts = await db('ai_prompts')
      .where({ is_active: true })
      .orderBy('sort_order', 'asc');
    return success(res, prompts);
  } catch (err) {
    logger.error('List AI prompts error:', err);
    return error(res, 'Failed to list prompts', 500);
  }
});

// POST /api/v1/ai/completion — Send text to custom AI model for rewriting
router.post('/completion', perm('ai:use'), async (req, res) => {
  try {
    const schema = z.object({
      prompt_key: z.string(),
      content: z.string().min(1).max(10000),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    // Get prompt
    const prompt = await db('ai_prompts').where({ key: data.prompt_key, is_active: true }).first();
    if (!prompt) return error(res, 'Prompt not found', 404);

    // Get AI provider config
    const provider = await db('ai_providers').where({ is_active: true }).first();

    // Use provider config or fall back to env vars
    const apiUrl = provider?.api_url || process.env.AI_MODEL_URL;
    const apiKey = provider?.api_key || process.env.AI_MODEL_API_KEY;
    const timeout = parseInt(process.env.AI_MODEL_TIMEOUT || '30000');

    if (!apiUrl) {
      return error(res, 'AI model not configured', 400);
    }

    // Build the full prompt
    const fullPrompt = `${prompt.prompt}\n\nOriginal message:\n${data.content}\n\nRewritten message:`;

    // Call custom model API (supports OpenAI-compatible and generic formats)
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const requestBody = {
      prompt: fullPrompt,
      max_tokens: 2048,
      temperature: 0.7,
      ...(provider?.config || {}),
    };

    // Also support chat completion format
    if (provider?.config?.chat_format) {
      requestBody.messages = [
        { role: 'system', content: prompt.prompt },
        { role: 'user', content: data.content },
      ];
      delete requestBody.prompt;
    }

    const response = await axios.post(apiUrl, requestBody, {
      headers,
      timeout,
    });

    // Extract response text (supports multiple response formats)
    let resultText = '';
    if (response.data.choices && response.data.choices[0]) {
      // OpenAI-compatible format
      resultText = response.data.choices[0].text ||
                   response.data.choices[0].message?.content ||
                   '';
    } else if (response.data.generated_text) {
      // HuggingFace format
      resultText = response.data.generated_text;
    } else if (response.data.text) {
      resultText = response.data.text;
    } else if (response.data.response) {
      resultText = response.data.response;
    } else if (typeof response.data === 'string') {
      resultText = response.data;
    }

    return success(res, { content: resultText.trim() });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    if (err.code === 'ECONNREFUSED') {
      return error(res, 'AI model server is not reachable', 503);
    }
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED') {
      return error(res, 'AI model request timed out', 504);
    }
    logger.error('AI completion error:', err.message);
    return error(res, 'AI completion failed', 500);
  }
});

// PUT /api/v1/ai/provider — Update AI provider config (admin)
router.put('/provider', perm('ai:write'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(200),
      api_url: z.string().url(),
      api_key: z.string().optional(),
      config: z.object({}).passthrough().optional(),
    });
    const data = schema.parse(req.body);
    const db = getDB();

    const existing = await db('ai_providers').first();
    if (existing) {
      await db('ai_providers').where({ id: existing.id }).update({
        name: data.name,
        api_url: data.api_url,
        api_key: data.api_key || existing.api_key,
        config: JSON.stringify(data.config || {}),
        updated_at: new Date(),
      });
    } else {
      await db('ai_providers').insert({
        name: data.name,
        provider: 'custom',
        api_url: data.api_url,
        api_key: data.api_key || '',
        config: JSON.stringify(data.config || {}),
      });
    }

    return success(res, { message: 'AI provider updated' });
  } catch (err) {
    if (err instanceof z.ZodError) return error(res, err.errors[0].message, 400);
    logger.error('Update AI provider error:', err);
    return error(res, 'Failed to update provider', 500);
  }
});

// PUT /api/v1/ai/prompts/:id — Update prompt
router.put('/prompts/:id', perm('ai:write'), async (req, res) => {
  try {
    const db = getDB();
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (req.body.prompt) updates.prompt = req.body.prompt;
    if (req.body.is_active !== undefined) updates.is_active = req.body.is_active;
    updates.updated_at = new Date();
    await db('ai_prompts').where({ id: req.params.id }).update(updates);
    return success(res, { message: 'Prompt updated' });
  } catch (err) {
    return error(res, 'Failed to update prompt', 500);
  }
});

// GET /api/v1/ai/provider
router.get('/provider', perm('ai:read'), async (req, res) => {
  try {
    const db = getDB();
    const provider = await db('ai_providers').first();
    if (provider) {
      provider.api_key = provider.api_key ? '••••••••' : '';
    }
    return success(res, provider || null);
  } catch (err) {
    return error(res, 'Failed to get provider', 500);
  }
});

module.exports = router;
