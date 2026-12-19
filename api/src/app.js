import crypto from 'node:crypto';
import os from 'node:os';
import express from 'express';
import { config } from './config.js';
import { logger } from './logger.js';
import { pool } from './db.js';
import { redis } from './cache.js';
import { register, httpRequests, httpDuration } from './metrics.js';
import { authenticate, requireRole } from './auth.js';
import { errorHandler, HttpError } from './errors.js';
import { authRouter } from './routes/auth.js';
import { studentsRouter, enrollmentsRouter } from './routes/students.js';
import { departmentsRouter, coursesRouter } from './routes/catalog.js';
import { dashboardRouter } from './routes/dashboard.js';
import { usersRouter, auditRouter } from './routes/admin.js';
import { systemRouter } from './routes/system.js';

const HOSTNAME = os.hostname();
const QUIET_PATHS = new Set(['/metrics', '/health/live', '/health/ready']);

/** Request id, "served by" header, Prometheus metrics and an access log line. */
function requestContext(req, res, next) {
  const incoming = req.headers['x-request-id'];
  req.id = typeof incoming === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  res.set('X-Served-By', HOSTNAME);

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    const route = req.route ? `${req.baseUrl}${req.route.path === '/' ? '' : req.route.path}` || '/' : 'unmatched';
    httpRequests.inc({ method: req.method, route, status: res.statusCode });
    httpDuration.observe({ method: req.method, route }, seconds);
    if (!QUIET_PATHS.has(req.path)) {
      logger.info('request', {
        reqId: req.id,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        ms: Math.round(seconds * 1000 * 10) / 10,
        user: req.user?.username,
      });
    }
  });
  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, uniquelocal'); // nginx runs on the Docker network
  app.use(requestContext);

  // ---- Container health & metrics (not exposed through nginx) ----
  app.get('/health/live', (req, res) => res.json({ status: 'ok' }));
  app.get('/health/ready', async (req, res) => {
    const checks = {};
    try {
      await pool.query('SELECT 1');
      checks.database = 'up';
    } catch {
      checks.database = 'down';
    }
    try {
      await redis.ping();
      checks.redis = 'up';
    } catch {
      checks.redis = 'down';
    }
    // Redis is a cache: the API can serve without it, so only the database decides readiness
    const ready = checks.database === 'up';
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not ready', checks });
  });
  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.send(await register.metrics());
  });

  // ---- REST API ----
  app.use('/api', express.json({ limit: '100kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/config', (req, res) => {
    res.json({ version: config.appVersion });
  });
  app.use('/api/auth', authRouter);

  app.use('/api', authenticate);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/enrollments', enrollmentsRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/system', systemRouter);
  app.use('/api/users', requireRole('admin'), usersRouter);
  app.use('/api/audit', requireRole('admin'), auditRouter);

  // Used by nginx auth_request to protect Grafana, Prometheus and Adminer
  app.get('/api/auth/verify-admin', requireRole('admin'), (req, res) => res.status(204).end());

  app.use('/api', () => {
    throw new HttpError(404, 'API endpoint not found');
  });
  app.use(errorHandler);
  return app;
}
