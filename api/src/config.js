import fs from 'node:fs';

/**
 * Reads a setting from the environment. If NAME_FILE is set (Docker secrets),
 * the value is read from that file instead, so passwords never appear in
 * `docker inspect` output or in the compose file.
 */
function env(name, fallback) {
  const file = process.env[`${name}_FILE`];
  if (file) return fs.readFileSync(file, 'utf8').trim();
  const value = process.env[name];
  if (value === undefined || value === '') {
    if (fallback === undefined) throw new Error(`Missing required environment variable ${name}`);
    return fallback;
  }
  return value;
}

export const config = {
  port: Number(env('PORT', '3000')),
  nodeEnv: env('NODE_ENV', 'production'),
  appVersion: env('APP_VERSION', '2.0.0'),
  db: {
    host: env('DB_HOST', 'db'),
    port: Number(env('DB_PORT', '5432')),
    database: env('DB_NAME', 'sis'),
    user: env('DB_USER', 'sis'),
    password: env('DB_PASSWORD', ''),
    max: Number(env('DB_POOL_MAX', '10')),
  },
  redisUrl: env('REDIS_URL', 'redis://redis:6379'),
  jwtSecret: env('JWT_SECRET', ''),
  jwtTtlSeconds: Number(env('JWT_TTL_SECONDS', '28800')),
  cookieSecure: env('COOKIE_SECURE', 'false') === 'true',
  prometheusUrl: env('PROMETHEUS_URL', 'http://prometheus:9090'),
  grafanaUrl: env('GRAFANA_URL', 'http://grafana:3000'),
  seed: {
    adminPassword: env('ADMIN_PASSWORD', 'Admin@2026'),
    staffPassword: env('STAFF_PASSWORD', 'Registrar@2026'),
    viewerPassword: env('VIEWER_PASSWORD', 'Viewer@2026'),
    demoData: env('SEED_DEMO_DATA', 'true') === 'true',
  },
};
