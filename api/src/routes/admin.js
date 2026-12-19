// User management and audit log (administrators only)
import { Router } from 'express';
import { query } from '../db.js';
import { hashPassword, checkPasswordPolicy, publicUser, ROLES } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { validate, idParam, pagination } from '../validate.js';
import { audit } from '../audit.js';

export const usersRouter = Router();

const userSchema = {
  username: { type: 'string', required: true, pattern: /^[A-Za-z0-9._-]{3,30}$/, message: 'Username must be 3-30 letters, digits, dots, dashes or underscores', label: 'Username' },
  full_name: { type: 'string', required: true, max: 100, label: 'Full name' },
  role: { type: 'string', required: true, enum: ROLES, label: 'Role' },
  is_active: { type: 'boolean', default: true, label: 'Active' },
  password: { type: 'string', max: 128, label: 'Password' },
};

async function activeAdminCount(excludeId) {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND is_active AND id <> $1`,
    [excludeId],
  );
  return rows[0].n;
}

usersRouter.get('/', async (req, res) => {
  const { rows } = await query('SELECT * FROM users ORDER BY role, username');
  res.json({ data: rows.map(publicUser) });
});

usersRouter.post('/', async (req, res) => {
  const data = validate(userSchema, req.body);
  const policyError = checkPasswordPolicy(data.password || '');
  if (policyError) throw new HttpError(422, 'Please correct the highlighted fields', { password: policyError });
  const { rows } = await query(
    `INSERT INTO users (username, full_name, role, is_active, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [data.username, data.full_name, data.role, data.is_active, await hashPassword(data.password)],
  );
  await audit(req, 'create', 'user', rows[0].id, { username: data.username, role: data.role });
  res.status(201).json(publicUser(rows[0]));
});

usersRouter.put('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'User');
  const data = validate(userSchema, req.body);
  const before = await query('SELECT * FROM users WHERE id = $1', [id]);
  if (!before.rows[0]) throw notFound('User');
  const old = before.rows[0];

  const losingAdmin = old.role === 'admin' && old.is_active && (data.role !== 'admin' || !data.is_active);
  if (losingAdmin && id === req.user.id) throw new HttpError(409, 'You cannot remove your own administrator access');
  if (losingAdmin && (await activeAdminCount(id)) === 0) throw new HttpError(409, 'At least one active administrator is required');

  if (data.password) {
    const policyError = checkPasswordPolicy(data.password);
    if (policyError) throw new HttpError(422, 'Please correct the highlighted fields', { password: policyError });
  }

  const { rows } = await query(
    `UPDATE users SET username = $1, full_name = $2, role = $3, is_active = $4,
       password_hash = COALESCE($5, password_hash)
     WHERE id = $6 RETURNING *`,
    [data.username, data.full_name, data.role, data.is_active, data.password ? await hashPassword(data.password) : null, id],
  );
  await audit(req, 'update', 'user', id, {
    username: data.username,
    role: old.role !== data.role ? [old.role, data.role] : undefined,
    active: old.is_active !== data.is_active ? [old.is_active, data.is_active] : undefined,
    passwordReset: Boolean(data.password) || undefined,
  });
  res.json(publicUser(rows[0]));
});

usersRouter.delete('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'User');
  if (id === req.user.id) throw new HttpError(409, 'You cannot delete your own account');
  const before = await query('SELECT * FROM users WHERE id = $1', [id]);
  if (!before.rows[0]) throw notFound('User');
  if (before.rows[0].role === 'admin' && before.rows[0].is_active && (await activeAdminCount(id)) === 0) {
    throw new HttpError(409, 'At least one active administrator is required');
  }
  await query('DELETE FROM users WHERE id = $1', [id]);
  await audit(req, 'delete', 'user', id, { username: before.rows[0].username });
  res.status(204).end();
});

// ---- Audit log ----

export const auditRouter = Router();

auditRouter.get('/', async (req, res) => {
  const { page, pageSize, offset } = pagination(req.query, 25);
  const where = [];
  const params = [];
  for (const key of ['entity', 'action', 'username']) {
    if (req.query[key]) {
      params.push(String(req.query[key]));
      where.push(`${key} = $${params.length}`);
    }
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [list, count, facets] = await Promise.all([
    query(`SELECT * FROM audit_logs ${clause} ORDER BY created_at DESC, id DESC LIMIT ${pageSize} OFFSET ${offset}`, params),
    query(`SELECT COUNT(*)::int AS total FROM audit_logs ${clause}`, params),
    query(`SELECT
      ARRAY(SELECT DISTINCT entity FROM audit_logs ORDER BY 1) AS entities,
      ARRAY(SELECT DISTINCT action FROM audit_logs ORDER BY 1) AS actions,
      ARRAY(SELECT DISTINCT username FROM audit_logs WHERE username IS NOT NULL ORDER BY 1) AS usernames`),
  ]);
  res.json({ data: list.rows, total: count.rows[0].total, page, pageSize, facets: facets.rows[0] });
});
