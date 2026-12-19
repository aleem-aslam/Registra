import { HttpError } from './errors.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value) {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Validates `input` against a schema and returns a cleaned object.
 * Throws HttpError 422 with a { field: message } map on failure.
 *
 * Rule options: type (string|email|int|number|date|boolean), required, label,
 * min, max, pattern, message, enum, default, past (dates).
 */
export function validate(schema, input) {
  const source = input && typeof input === 'object' ? input : {};
  const out = {};
  const errors = {};

  for (const [key, rule] of Object.entries(schema)) {
    const label = rule.label || key;
    let value = source[key];
    if (typeof value === 'string') value = value.trim();

    if (value === undefined || value === null || value === '') {
      if (rule.required) errors[key] = `${label} is required`;
      else out[key] = rule.default !== undefined ? rule.default : null;
      continue;
    }

    let error = null;
    switch (rule.type) {
      case 'string':
      case 'email': {
        value = String(value);
        if (rule.type === 'email') {
          value = value.toLowerCase();
          if (!EMAIL.test(value)) error = `${label} must be a valid email address`;
        }
        if (!error && rule.min !== undefined && value.length < rule.min) error = `${label} must be at least ${rule.min} characters`;
        if (!error && rule.max !== undefined && value.length > rule.max) error = `${label} must be at most ${rule.max} characters`;
        if (!error && rule.pattern && !rule.pattern.test(value)) error = rule.message || `${label} has an invalid format`;
        if (!error && rule.enum && !rule.enum.includes(value)) error = `${label} must be one of: ${rule.enum.join(', ')}`;
        break;
      }
      case 'int':
      case 'number': {
        const n = Number(value);
        if (!Number.isFinite(n) || (rule.type === 'int' && !Number.isInteger(n))) {
          error = `${label} must be a ${rule.type === 'int' ? 'whole number' : 'number'}`;
        } else if (rule.min !== undefined && n < rule.min) {
          error = `${label} must be at least ${rule.min}`;
        } else if (rule.max !== undefined && n > rule.max) {
          error = `${label} must be at most ${rule.max}`;
        } else {
          value = n;
        }
        break;
      }
      case 'date': {
        value = String(value);
        if (!isRealDate(value)) error = `${label} must be a valid date (YYYY-MM-DD)`;
        else if (rule.past && value > new Date().toISOString().slice(0, 10)) error = `${label} cannot be in the future`;
        break;
      }
      case 'boolean': {
        if (value === true || value === 'true') value = true;
        else if (value === false || value === 'false') value = false;
        else error = `${label} must be true or false`;
        break;
      }
      default:
        throw new Error(`Unknown rule type ${rule.type}`);
    }

    if (error) errors[key] = error;
    else out[key] = value;
  }

  if (Object.keys(errors).length) throw new HttpError(422, 'Please correct the highlighted fields', errors);
  return out;
}

/** Parses a positive integer route parameter or throws 404. */
export function idParam(value, what = 'Record') {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2_147_483_647) throw new HttpError(404, `${what} not found`);
  return n;
}

/** Common pagination query parameters. */
export function pagination(q, defaultSize = 20) {
  const page = Math.max(1, Number.parseInt(q.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(q.pageSize, 10) || defaultSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** Escapes % and _ so user input is matched literally in ILIKE. */
export const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, '\\$&')}%`;
