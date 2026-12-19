import client from 'prom-client';
import { pool } from './db.js';

// Prometheus metrics, scraped from every API replica at /metrics
export const register = new client.Registry();
register.setDefaultLabels({ service: 'sis-api' });
client.collectDefaultMetrics({ register });

export const httpRequests = new client.Counter({
  name: 'sis_http_requests_total',
  help: 'HTTP requests handled by the API',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

export const httpDuration = new client.Histogram({
  name: 'sis_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

export const loginAttempts = new client.Counter({
  name: 'sis_auth_logins_total',
  help: 'Login attempts by result',
  labelNames: ['result'],
  registers: [register],
});

export const cacheRequests = new client.Counter({
  name: 'sis_cache_requests_total',
  help: 'Redis cache lookups by result',
  labelNames: ['result'],
  registers: [register],
});

new client.Gauge({
  name: 'sis_db_pool_connections',
  help: 'PostgreSQL connection pool state',
  labelNames: ['state'],
  registers: [register],
  collect() {
    this.set({ state: 'total' }, pool.totalCount);
    this.set({ state: 'idle' }, pool.idleCount);
    this.set({ state: 'waiting' }, pool.waitingCount);
  },
});
