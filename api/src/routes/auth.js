import { Router } from 'express';
import { query } from '../db.js';
import { redis } from '../cache.js';
import {
  authenticate, signSession, sessionCookieOptions, verifyPassword, hashPassword, checkPasswordPolicy,
  publicUser, SESSION_COOKIE, DUMMY_HASH,
} from '../auth.js';
import { HttpError } from '../errors.js';
import { validate } from '../validate.js';
import { audit } from '../audit.js';
import { loginAttempts } from '../metrics.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_SECONDS = 15 * 60;

export const authRouter = Router();

// POST /api/auth/login
authRouter.post('/login', async (req, res) => {
  const { username, password } = validate({
    username: { type: 'string', required: true, max: 50, label: 'Username' },
    password: { type: 'string', required: true, max: 200, label: 'Password' },
  }, req.body);

  const lockKey = `login:failed:${req.ip}:${username.toLowerCase()}`;
  let failures = 0;
  try {
    failures = Number(await redis.get(lockKey)) || 0;
  } catch {
    /* Redis down: no lockout, login still works */
  }
  if (failures >= MAX_FAILED_ATTEMPTS) {
    loginAttempts.inc({ result: 'locked' });
    throw new HttpError(429, 'Too many failed attempts. Please wait 15 minutes and try again.');
  }

  const { rows } = await query('SELECT * FROM users WHERE username = $1', [username]);
  const user = rows[0];
  const passwordOk = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !passwordOk || !user.is_active) {
    try {
      await redis.multi().incr(lockKey).expire(lockKey, LOCK_SECONDS).exec();
    } catch {
      /* ignore */
    }
    loginAttempts.inc({ result: 'failure' });
    await audit(req, 'login_failed', 'session', null, { username });
    throw new HttpError(401, user && passwordOk && !user.is_active ? 'This account is disabled' : 'Invalid username or password');
  }

  redis.del(lockKey).catch(() => {});
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  const { token } = signSession(user);
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  loginAttempts.inc({ result: 'success' });
  req.user = { id: user.id, username: user.username };
  await audit(req, 'login', 'session', user.id);
  res.json({ user: publicUser(user) });
});

// POST /api/auth/logout  (revokes the token in Redis until it expires)
authRouter.post('/logout', authenticate, async (req, res) => {
  const ttl = Math.max(1, req.user.exp - Math.floor(Date.now() / 1000));
  try {
    await redis.set(`revoked:${req.user.jti}`, '1', 'EX', ttl);
  } catch {
    /* cookie is still cleared below */
  }
  await audit(req, 'logout', 'session', req.user.id);
  res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
  res.status(204).end();
});

// GET /api/auth/me
authRouter.get('/me', authenticate, async (req, res) => {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  res.json({ user: publicUser(rows[0]), sessionExpiresAt: new Date(req.user.exp * 1000).toISOString() });
});

// POST /api/auth/change-password
authRouter.post('/change-password', authenticate, async (req, res) => {
  const data = validate({
    current_password: { type: 'string', required: true, max: 200, label: 'Current password' },
    new_password: { type: 'string', required: true, max: 200, label: 'New password' },
  }, req.body);
  const policyError = checkPasswordPolicy(data.new_password);
  if (policyError) throw new HttpError(422, 'Please correct the highlighted fields', { new_password: policyError });

  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await verifyPassword(data.current_password, rows[0].password_hash))) {
    throw new HttpError(422, 'Please correct the highlighted fields', { current_password: 'Current password is incorrect' });
  }
  if (data.current_password === data.new_password) {
    throw new HttpError(422, 'Please correct the highlighted fields', { new_password: 'New password must be different' });
  }
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(data.new_password), req.user.id]);
  await audit(req, 'password_change', 'user', req.user.id);
  res.status(204).end();
});
