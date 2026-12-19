// Infrastructure status: which container served the request, and the health
// of every service in the Docker Compose stack.
import os from 'node:os';
import { Router } from 'express';
import { pool } from '../db.js';
import { redis } from '../cache.js';
import { config } from '../config.js';
import { requireRole } from '../auth.js';

export const startedAt = new Date();
export const systemRouter = Router();

function instanceInfo() {
  const mem = process.memoryUsage();
  return {
    hostname: os.hostname(),
    pid: process.pid,
    version: config.appVersion,
    node: process.version,
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    startedAt: startedAt.toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    memory: { rssBytes: mem.rss, heapUsedBytes: mem.heapUsed, heapTotalBytes: mem.heapTotal },
    cpus: os.cpus().length,
    loadAverage: os.loadavg().map((n) => Math.round(n * 100) / 100),
  };
}

async function timed(fn) {
  const start = process.hrtime.bigint();
  try {
    const detail = await fn();
    return { status: 'up', latencyMs: Number(process.hrtime.bigint() - start) / 1e6, ...detail };
  } catch (err) {
    return { status: 'down', latencyMs: Number(process.hrtime.bigint() - start) / 1e6, error: err.message };
  }
}

async function fetchJson(url, timeoutMs = 2000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function parseRedisInfo(text) {
  const out = {};
  for (const line of text.split('\r\n')) {
    const idx = line.indexOf(':');
    if (idx > 0) out[line.slice(0, idx)] = line.slice(idx + 1);
  }
  return out;
}

// GET /api/system/whoami  (lightweight; used by the load-balancing demo)
systemRouter.get('/whoami', (req, res) => {
  res.json({ hostname: os.hostname(), pid: process.pid, uptimeSeconds: Math.round(process.uptime()) });
});

// GET /api/system/status
systemRouter.get('/status', requireRole('admin'), async (req, res) => {
  const [postgres, redisStatus, prometheus, grafana] = await Promise.all([
    timed(async () => {
      const { rows } = await pool.query(`SELECT
        current_setting('server_version') AS version,
        pg_database_size(current_database())::bigint AS size_bytes,
        (SELECT COUNT(*) FROM pg_stat_activity WHERE datname = current_database())::int AS connections,
        (SELECT COUNT(*) FROM students)::int AS students,
        (SELECT COUNT(*) FROM enrollments)::int AS enrollments,
        EXTRACT(EPOCH FROM now() - pg_postmaster_start_time())::int AS uptime_seconds`);
      return {
        version: rows[0].version,
        sizeBytes: rows[0].size_bytes,
        connections: rows[0].connections,
        rows: { students: rows[0].students, enrollments: rows[0].enrollments },
        uptimeSeconds: rows[0].uptime_seconds,
        pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
      };
    }),
    timed(async () => {
      const info = parseRedisInfo(await redis.info());
      return {
        version: info.redis_version,
        usedMemoryBytes: Number(info.used_memory),
        connectedClients: Number(info.connected_clients),
        keys: await redis.dbsize(),
        uptimeSeconds: Number(info.uptime_in_seconds),
        hitRate: Number(info.keyspace_hits) + Number(info.keyspace_misses) > 0
          ? Math.round((1000 * Number(info.keyspace_hits)) / (Number(info.keyspace_hits) + Number(info.keyspace_misses))) / 10
          : null,
      };
    }),
    timed(async () => {
      const data = await fetchJson(`${config.prometheusUrl}/api/v1/query?query=${encodeURIComponent('up')}`);
      const targets = data.data.result.map((r) => ({
        job: r.metric.job,
        instance: r.metric.instance,
        up: r.value[1] === '1',
      }));
      return { targets };
    }),
    timed(async () => {
      const data = await fetchJson(`${config.grafanaUrl}/api/health`);
      return { version: data.version, database: data.database };
    }),
  ]);

  const apiReplicas = prometheus.status === 'up'
    ? prometheus.targets.filter((t) => t.job === 'sis-api')
    : [];

  res.json({
    instance: instanceInfo(),
    apiReplicas,
    services: { postgres, redis: redisStatus, prometheus, grafana },
    checkedAt: new Date().toISOString(),
  });
});
