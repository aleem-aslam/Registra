// End-to-end smoke tests for the running SIS stack.
// Runs in a throwaway Node container attached to the stack's network:
//   docker run --rm --network sis_frontend -v "$PWD/tests:/tests:ro" \
//     -e ADMIN_PASSWORD=... node:24-alpine node /tests/smoke.mjs
// Exit code 0 = all tests passed.

const BASE = process.env.BASE_URL || 'http://proxy:8080';
const ADMIN = { username: 'admin', password: process.env.ADMIN_PASSWORD || 'Admin@2026' };
const VIEWER = { username: 'viewer', password: process.env.VIEWER_PASSWORD || 'Viewer@2026' };

const results = [];
let failures = 0;

async function test(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ ok: true, name, detail: detail || '', ms: Date.now() - started });
  } catch (err) {
    failures++;
    results.push({ ok: false, name, detail: err.message, ms: Date.now() - started });
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

/** Minimal HTTP client with a cookie jar per "user". */
function client() {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    async req(path, { method = 'GET', body, headers = {}, redirect = 'manual' } = {}) {
      const h = { ...headers };
      if (cookie) h.Cookie = cookie;
      let payload = body;
      if (body && typeof body === 'object') {
        payload = JSON.stringify(body);
        h['Content-Type'] = 'application/json';
      }
      const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const pair = setCookie.split(';')[0];
        cookie = pair.endsWith('=') ? '' : pair;
      }
      const type = res.headers.get('content-type') || '';
      const data = type.includes('json') ? await res.json() : await res.text();
      return { status: res.status, headers: res.headers, data };
    },
  };
}

const admin = client();
const viewer = client();
const anon = client();
const stamp = Date.now().toString().slice(-3);
const newStudent = {
  enrollment_no: `01-135299-${stamp}`,
  first_name: 'Smoke',
  last_name: 'Test',
  email: `smoke.test.${Date.now()}@example.com`,
  department_id: null,
  semester: 3,
  status: 'active',
  admission_date: '2025-09-01',
  city: 'Islamabad',
};
let studentId;

// ---- Web tier ----
await test('Web app is served by Nginx', async () => {
  const r = await anon.req('/');
  assert(r.status === 200, `status ${r.status}`);
  assert(String(r.data).includes('Registra'), 'page title missing');
  return `HTTP 200, ${String(r.data).length} bytes`;
});

await test('Security headers are present', async () => {
  const r = await anon.req('/');
  for (const h of ['content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy']) {
    assert(r.headers.get(h), `missing ${h}`);
  }
  assert(!/\d/.test(r.headers.get('server') || ''), 'server version is exposed');
  return 'CSP, X-Frame-Options, nosniff, Referrer-Policy; version hidden';
});

await test('Static assets load (CSS, JS, icon)', async () => {
  for (const p of ['/assets/css/app.css', '/assets/js/main.js', '/assets/img/favicon.svg']) {
    const r = await anon.req(p);
    assert(r.status === 200, `${p} returned ${r.status}`);
  }
  return '3 assets OK';
});

await test('Nginx health endpoint', async () => {
  const r = await anon.req('/healthz');
  assert(r.status === 200, `status ${r.status}`);
});

// ---- Authentication & authorisation ----
await test('API rejects requests without a session (401)', async () => {
  const r = await anon.req('/api/students');
  assert(r.status === 401, `status ${r.status}`);
});

// Nginx allows 10 sign-ins per minute per address. A previous run (or the rate-limit
// test) may have used them up, so wait and retry on 429 instead of failing.
async function signIn(c, body) {
  const deadline = Date.now() + 70_000;
  for (;;) {
    const r = await c.req('/api/auth/login', { method: 'POST', body });
    if (r.status !== 429 || Date.now() > deadline) return r;
    await new Promise((resolve) => setTimeout(resolve, 6000));
  }
}

await test('Wrong password is rejected', async () => {
  // A throwaway username, so repeated test runs never lock out a real account
  const r = await signIn(client(), { username: `smoke-${stamp}`, password: 'wrong-password-1' });
  assert(r.status === 401, `status ${r.status}`);
});

await test('Administrator can sign in (HttpOnly session cookie)', async () => {
  const r = await signIn(admin, ADMIN);
  assert(r.status === 200, `status ${r.status}: ${JSON.stringify(r.data)}`);
  assert(r.data.user.role === 'admin', 'role is not admin');
  return `signed in as ${r.data.user.fullName}`;
});

await test('Viewer can sign in', async () => {
  const r = await signIn(viewer, VIEWER);
  assert(r.status === 200, `status ${r.status}`);
});

await test('Viewer cannot create students (403)', async () => {
  const r = await viewer.req('/api/students', { method: 'POST', body: newStudent });
  assert(r.status === 403, `status ${r.status}`);
});

await test('Viewer cannot open admin tools or system status (403)', async () => {
  const r = await viewer.req('/grafana/');
  assert(r.status === 403, `Grafana returned ${r.status}`);
  const s = await viewer.req('/api/system/status');
  assert(s.status === 403, `system status returned ${s.status}`);
  return 'Grafana and system status both 403';
});

await test('Anonymous users are redirected from admin tools to sign-in', async () => {
  const r = await anon.req('/prometheus/');
  assert(r.status === 302, `status ${r.status}`);
  assert((r.headers.get('location') || '').includes('/#/login'), 'not redirected to login');
});

// ---- Data & business rules ----
await test('Dashboard returns statistics from PostgreSQL', async () => {
  const r = await admin.req('/api/dashboard');
  assert(r.status === 200, `status ${r.status}`);
  assert(r.data.totals.students > 0, 'no students');
  return `${r.data.totals.students} students, avg CGPA ${r.data.totals.avg_cgpa}`;
});

await test('Redis caches the dashboard (second request is a cache hit)', async () => {
  await admin.req('/api/dashboard');
  const r = await admin.req('/api/dashboard');
  assert(r.headers.get('x-cache') === 'HIT', `X-Cache was ${r.headers.get('x-cache')}`);
  return 'X-Cache: HIT';
});

await test('Students list supports search, filters and paging', async () => {
  const r = await admin.req('/api/students?semester=8&status=graduated&pageSize=5&sort=cgpa&order=desc');
  assert(r.status === 200, `status ${r.status}`);
  assert(r.data.data.length <= 5, 'page size ignored');
  assert(r.data.data.every((s) => s.semester === 8 && s.status === 'graduated'), 'filter ignored');
  const cgpas = r.data.data.map((s) => s.cgpa);
  assert(cgpas.every((c, i) => i === 0 || cgpas[i - 1] >= c), 'not sorted by CGPA');
  return `${r.data.total} graduated students`;
});

await test('Invalid student data is rejected with field errors (422)', async () => {
  const r = await admin.req('/api/students', { method: 'POST', body: { ...newStudent, enrollment_no: '123', email: 'bad' } });
  assert(r.status === 422, `status ${r.status}`);
  assert(r.data.details.enrollment_no && r.data.details.email, 'field errors missing');
});

await test('Create, read, update and delete a student', async () => {
  const depts = await admin.req('/api/departments');
  newStudent.department_id = depts.data.data[0].id;

  const created = await admin.req('/api/students', { method: 'POST', body: newStudent });
  assert(created.status === 201, `create returned ${created.status}: ${JSON.stringify(created.data)}`);
  studentId = created.data.id;

  const dup = await admin.req('/api/students', { method: 'POST', body: newStudent });
  assert(dup.status === 409, `duplicate returned ${dup.status}`);

  const read = await admin.req(`/api/students/${studentId}`);
  assert(read.status === 200 && read.data.enrollment_no === newStudent.enrollment_no, 'read failed');

  const updated = await admin.req(`/api/students/${studentId}`, { method: 'PUT', body: { ...newStudent, semester: 4 } });
  assert(updated.status === 200 && updated.data.semester === 4, 'update failed');

  const courses = await admin.req(`/api/courses?department=${newStudent.department_id}&semester=1`);
  const reg = await admin.req(`/api/students/${studentId}/enrollments`, {
    method: 'POST', body: { course_id: courses.data.data[0].id, term: 'Fall 2025', marks: 86, attendance: 92 },
  });
  assert(reg.status === 201, `register returned ${reg.status}`);
  const withGrade = await admin.req(`/api/students/${studentId}`);
  assert(withGrade.data.cgpa === 4, `CGPA should be 4.00, got ${withGrade.data.cgpa}`);

  const del = await admin.req(`/api/students/${studentId}`, { method: 'DELETE' });
  assert(del.status === 204, `delete returned ${del.status}`);
  const gone = await admin.req(`/api/students/${studentId}`);
  assert(gone.status === 404, 'student still exists');
  return 'create → duplicate check → read → update → grade → delete';
});

await test('CSV export downloads student records', async () => {
  const r = await admin.req('/api/students/export?department=1');
  assert(r.status === 200, `status ${r.status}`);
  assert((r.headers.get('content-disposition') || '').includes('attachment'), 'not a download');
  const lines = String(r.data).trim().split('\n');
  assert(lines[0].includes('enrollment_no'), 'header row missing');
  return `${lines.length - 1} rows`;
});

await test('Changes are recorded in the audit log', async () => {
  const r = await admin.req('/api/audit?entity=student&action=delete');
  assert(r.status === 200, `status ${r.status}`);
  assert(r.data.data.some((a) => a.entity_id === String(studentId)), 'delete not audited');
});

// ---- Infrastructure ----
await test('Requests are load balanced across API replicas', async () => {
  const hosts = new Map();
  for (let i = 0; i < 30; i++) {
    const r = await admin.req('/api/system/whoami');
    const h = r.headers.get('x-served-by');
    hosts.set(h, (hosts.get(h) || 0) + 1);
  }
  const replicas = Number(process.env.EXPECTED_REPLICAS || 2);
  assert(hosts.size >= Math.min(2, replicas), `only ${hosts.size} container(s) answered`);
  return [...hosts.entries()].map(([h, n]) => `${h}=${n}`).join(', ');
});

await test('All services report healthy', async () => {
  const r = await admin.req('/api/system/status');
  assert(r.status === 200, `status ${r.status}`);
  const down = Object.entries(r.data.services).filter(([, s]) => s.status !== 'up').map(([n]) => n);
  assert(!down.length, `down: ${down.join(', ')}`);
  return `postgres ${r.data.services.postgres.version}, redis ${r.data.services.redis.version}, grafana ${r.data.services.grafana.version}`;
});

await test('Prometheus scrapes every target', async () => {
  // Newly started containers need one DNS refresh + one scrape (up to ~30 s) before they report "up"
  const deadline = Date.now() + 45_000;
  for (;;) {
    const r = await admin.req('/prometheus/api/v1/targets?state=active');
    assert(r.status === 200, `status ${r.status}`);
    const targets = r.data.data.activeTargets;
    const down = targets.filter((t) => t.health !== 'up').map((t) => `${t.labels.job}/${t.labels.instance} (${t.health})`);
    if (!down.length) return `${targets.length} targets up`;
    assert(Date.now() < deadline, `not up after 45 s: ${down.join(', ')}`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
});

await test('Grafana is reachable for administrators', async () => {
  const r = await admin.req('/grafana/api/health');
  assert(r.status === 200, `status ${r.status}`);
  const d = await admin.req('/grafana/api/dashboards/uid/sis-overview');
  assert(d.status === 200, `dashboard returned ${d.status}`);
  return `dashboard "${d.data.dashboard.title}" provisioned`;
});

await test('Sign-out revokes the session token', async () => {
  const before = admin.cookie;
  const r = await admin.req('/api/auth/logout', { method: 'POST' });
  assert(r.status === 204, `status ${r.status}`);
  const reuse = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: before } });
  assert(reuse.status === 401, `old token still works (${reuse.status})`);
});

await test('Nginx rate-limits repeated sign-in attempts (429)', async () => {
  const c = client();
  const statuses = [];
  for (let i = 0; i < 12; i++) {
    const r = await c.req('/api/auth/login', { method: 'POST', body: { username: `nobody${stamp}`, password: 'x1234567' } });
    statuses.push(r.status);
  }
  assert(statuses.includes(429), `no 429 in ${statuses.join(',')}`);
  return `${statuses.filter((s) => s === 429).length} of 12 attempts blocked`;
});

// ---- Report ----
const width = Math.max(...results.map((r) => r.name.length));
console.log('');
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(width)}  ${String(r.ms).padStart(5)} ms  ${r.detail}`);
}
console.log('');
console.log(`${results.length - failures} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
