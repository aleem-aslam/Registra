import { query } from './db.js';
import { logger } from './logger.js';

/**
 * Writes an entry to the audit trail. Never throws: a failed audit write
 * is logged but does not fail the user's request.
 */
export async function audit(req, action, entity, entityId = null, details = null) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, username, action, entity, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        req.user?.id ?? null,
        req.user?.username ?? null,
        action,
        entity,
        entityId === null || entityId === undefined ? null : String(entityId),
        details ? JSON.stringify(details) : null,
        req.ip ?? null,
      ],
    );
  } catch (err) {
    logger.warn('Audit log write failed', { err: err.message, action, entity });
  }
}

/** Returns { field: [old, new] } for fields whose value changed. */
export function diff(before, after, fields) {
  const changes = {};
  for (const f of fields) {
    const a = before[f] ?? null;
    const b = after[f] ?? null;
    if (String(a) !== String(b)) changes[f] = [a, b];
  }
  return changes;
}
