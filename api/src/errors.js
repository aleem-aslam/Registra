import { logger } from './logger.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);

// Friendly messages for PostgreSQL unique constraints
const UNIQUE_MESSAGES = {
  students_enrollment_no_key: { field: 'enrollment_no', message: 'This enrollment number already exists' },
  students_email_key: { field: 'email', message: 'This email is already used by another student' },
  departments_code_key: { field: 'code', message: 'This department code already exists' },
  departments_name_key: { field: 'name', message: 'This department name already exists' },
  courses_code_key: { field: 'code', message: 'This course code already exists' },
  enrollments_student_id_course_id_key: { field: 'course_id', message: 'The student is already enrolled in this course' },
  users_username_key: { field: 'username', message: 'This username is already taken' },
};

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large' });
  }
  // PostgreSQL error codes
  if (err.code === '23505') {
    const known = UNIQUE_MESSAGES[err.constraint];
    return res.status(409).json({
      error: known ? known.message : 'A record with the same unique value already exists',
      details: known ? { [known.field]: known.message } : undefined,
    });
  }
  if (err.code === '23503') {
    return res.status(409).json({ error: 'This record is linked to other records and cannot be removed or changed' });
  }
  if (['23514', '22P02', '22007', '22008', '22003'].includes(err.code)) {
    return res.status(422).json({ error: 'One or more values are out of the allowed range' });
  }

  logger.error('Unhandled error', { err, reqId: req.id, path: req.originalUrl });
  res.status(500).json({ error: 'Internal server error', requestId: req.id });
}
