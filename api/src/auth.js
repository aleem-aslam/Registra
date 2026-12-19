import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { query } from './db.js';
import { redis } from './cache.js';
import { HttpError } from './errors.js';

export const SESSION_COOKIE = 'sis_session';
export const ROLES = ['admin', 'staff', 'viewer'];

export const hashPassword = (password) => bcrypt.hash(password, 10);
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

// Used to keep login timing the same whether or not the username exists
export const DUMMY_HASH = bcrypt.hashSync('timing-safe-dummy-password', 10);

/** At least 8 characters with at least one letter and one digit. */
export function checkPasswordPolicy(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters';
  if (password.length > 128) return 'Password must be at most 128 characters';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain letters and numbers';
  return null;
}

export function signSession(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: String(user.id), role: user.role, username: user.username, jti },
    config.jwtSecret,
    { expiresIn: config.jwtTtlSeconds, issuer: 'sis-api' },
  );
  return { token, jti };
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.cookieSecure,
    maxAge: config.jwtTtlSeconds * 1000,
    path: '/',
  };
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    try {
      out[key] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[key] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

function readToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7);
  return parseCookies(req.headers.cookie)[SESSION_COOKIE];
}

export const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  fullName: u.full_name,
  role: u.role,
  isActive: u.is_active,
  lastLoginAt: u.last_login_at,
  createdAt: u.created_at,
});

/** Verifies the session (cookie or Bearer token) and loads the current user. */
export async function authenticate(req, res, next) {
  const token = readToken(req);
  if (!token) throw new HttpError(401, 'Authentication required');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { issuer: 'sis-api' });
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.');
  }

  try {
    if (await redis.exists(`revoked:${payload.jti}`)) throw new HttpError(401, 'You have been signed out');
  } catch (err) {
    if (err instanceof HttpError) throw err;
    // Redis unavailable: token signature is still verified, continue
  }

  const { rows } = await query(
    'SELECT id, username, full_name, role, is_active FROM users WHERE id = $1',
    [payload.sub],
  );
  const user = rows[0];
  if (!user || !user.is_active) throw new HttpError(401, 'This account is disabled');

  req.user = {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    jti: payload.jti,
    exp: payload.exp,
  };
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    throw new HttpError(403, 'You do not have permission to perform this action');
  }
  next();
};
