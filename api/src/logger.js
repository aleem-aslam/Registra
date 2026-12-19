// Structured JSON logger: one JSON object per line on stdout/stderr,
// which is what `docker logs` and log collectors expect.

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;

function write(level, msg, fields = {}) {
  if (LEVELS[level] < minLevel) return;
  const entry = { time: new Date().toISOString(), level, msg, ...fields };
  if (entry.err instanceof Error) {
    entry.err = { message: entry.err.message, stack: entry.err.stack };
  }
  const line = JSON.stringify(entry) + '\n';
  if (level === 'error' || level === 'warn') process.stderr.write(line);
  else process.stdout.write(line);
}

export const logger = {
  debug: (msg, fields) => write('debug', msg, fields),
  info: (msg, fields) => write('info', msg, fields),
  warn: (msg, fields) => write('warn', msg, fields),
  error: (msg, fields) => write('error', msg, fields),
};
