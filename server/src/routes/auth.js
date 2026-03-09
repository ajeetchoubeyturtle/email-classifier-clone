const express = require('express');
const { hash, verify } = require('@node-rs/bcrypt');
const { getDB } = require('../database/connection');
const { generateCsrfToken } = require('../middleware/csrf');
const { success, error } = require('../utils/envelope');
const logger = require('../config/logger');
const { z } = require('zod');

const router = express.Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// POST /api/v1/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const db = getDB();

    const user = await db('users')
      .where({ email, user_type: 'agent', is_active: true })
      .first();

    if (!user) {
      return error(res, 'Invalid email or password', 401);
    }

    const isValid = await verify(password, user.password_hash);
    if (!isValid) {
      return error(res, 'Invalid email or password', 401);
    }

    // Set session
    req.session.userId = user.id;
    req.session.email = user.email;
    req.session.firstName = user.first_name;
    req.session.lastName = user.last_name;

    // Update last login
    await db('users').where({ id: user.id }).update({ last_login_at: new Date() });

    // Log activity
    await db('activity_logs').insert({
      user_id: user.id,
      action: 'login',
      ip_address: req.ip,
    });

    // Generate CSRF token
    const csrfToken = generateCsrfToken(req, res);

    // Get user roles and permissions
    const roles = await db('user_roles')
      .join('roles', 'roles.id', 'user_roles.role_id')
      .where('user_roles.user_id', user.id)
      .select('roles.name', 'roles.permissions');

    const permissions = new Set();
    roles.forEach(r => r.permissions.forEach(p => permissions.add(p)));

    return success(res, {
      user: {
        id: user.id,
        uuid: user.uuid,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        avatar_url: user.avatar_url,
        availability_status: user.availability_status,
      },
      roles: roles.map(r => r.name),
      permissions: [...permissions],
      csrf_token: csrfToken,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, 'Invalid input', 400);
    }
    logger.error('Login error:', err);
    return error(res, 'Login failed', 500);
  }
});

// POST /api/v1/auth/logout
router.post('/logout', async (req, res) => {
  try {
    if (req.session && req.session.userId) {
      const db = getDB();
      await db('activity_logs').insert({
        user_id: req.session.userId,
        action: 'logout',
        ip_address: req.ip,
      });
    }

    req.session.destroy((err) => {
      if (err) logger.error('Session destroy error:', err);
      res.clearCookie('libredesk_session');
      return success(res, { message: 'Logged out' });
    });
  } catch (err) {
    logger.error('Logout error:', err);
    return error(res, 'Logout failed', 500);
  }
});

// POST /api/v1/auth/reset-password
router.post('/reset-password', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      current_password: z.string().min(1),
      new_password: z.string().min(8),
    });
    const { email, current_password, new_password } = schema.parse(req.body);
    const db = getDB();

    const user = await db('users').where({ email, user_type: 'agent' }).first();
    if (!user) {
      return error(res, 'User not found', 404);
    }

    const isValid = await verify(current_password, user.password_hash);
    if (!isValid) {
      return error(res, 'Current password is incorrect', 400);
    }

    const hashedPassword = await hash(new_password, 12);
    await db('users').where({ id: user.id }).update({
      password_hash: hashedPassword,
      updated_at: new Date(),
    });

    return success(res, { message: 'Password updated' });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, 'Invalid input', 400);
    }
    logger.error('Reset password error:', err);
    return error(res, 'Password reset failed', 500);
  }
});

module.exports = router;
