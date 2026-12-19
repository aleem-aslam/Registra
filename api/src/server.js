import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { pool } from './db.js';
import { redis } from './cache.js';

if (!config.jwtSecret || config.jwtSecret.length < 32) {
  logger.error('JWT_SECRET must be set and at least 32 characters long');
  process.exit(1);
}

const app = createApp();
const server = app.listen(config.port, () => {
  logger.info('SIS API started', { port: config.port, version: config.appVersion, node: process.version });
});
// Keep idle connections open longer than nginx's upstream keepalive timeout
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

// Graceful shutdown: `docker stop` sends SIGTERM, finish in-flight requests first
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down', { signal });
  const force = setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  force.unref();
  server.close(async () => {
    await Promise.allSettled([pool.end(), redis.quit()]);
    logger.info('Shutdown complete');
    process.exit(0);
  });
  server.closeIdleConnections?.();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error('Unhandled promise rejection', { err }));
