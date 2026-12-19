import { api } from '../api.js';
import {
  html, setHtml, icon, $, toast, fmtBytes, fmtDuration, fmtNumber, fmtDateTime, can,
} from '../ui.js';
import { barChart } from '../charts.js';

function state(up, label) {
  return up
    ? html`<span class="pill pill-good">${icon('check')}${label || 'Healthy'}</span>`
    : html`<span class="pill pill-critical">${icon('alert')}${label || 'Unavailable'}</span>`;
}

const ms = (n) => (n === undefined || n === null ? '—' : `${n.toFixed(n < 10 ? 1 : 0)} ms`);

function serviceCard({ name, image, iconName, up, rows, note }) {
  return html`
    <section class="card service-card ${up ? '' : 'is-down'}">
      <header class="service-head">
        <span class="service-icon">${icon(iconName)}</span>
        <div><h3>${name}</h3><p class="muted mono">${image}</p></div>
        ${state(up)}
      </header>
      <dl class="kv">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
      ${note ? html`<p class="service-note muted">${note}</p>` : ''}
    </section>`;
}

export async function renderSystem(ctx) {
  const isAdmin = can(ctx.user, 'admin');
  let timer = null;
  ctx.onCleanup(() => clearInterval(timer));

  setHtml(ctx.el, html`
    <div class="page-head">
      <div>
        <h2 class="page-heading">Infrastructure</h2>
        <p class="muted">Live health of every container in the Docker Compose stack</p>
      </div>
      <div class="page-actions">
        <label class="check"><input type="checkbox" id="autoRefresh" checked> Auto-refresh every 10 s</label>
        <button class="btn btn-secondary" id="refreshBtn">${icon('refresh')}Refresh</button>
      </div>
    </div>

    <div id="topology"></div>
    <div id="instance"></div>
    <div class="service-grid" id="services"></div>

    <section class="card" id="lbCard">
      <header class="card-head">
        <div>
          <h2>Load-balancing test</h2>
          <p class="muted">Sends requests through Nginx and counts which API container answered each one</p>
        </div>
        <div class="page-actions">
          <select id="lbCount" aria-label="Number of requests"><option>20</option><option selected>50</option><option>100</option></select>
          <button class="btn btn-primary" id="lbRun">${icon('zap')}Run test</button>
        </div>
      </header>
      <div id="lbResult"><p class="muted">Run the test to see how requests are spread across the API replicas.
        Scale the API with <code>docker compose up -d --scale api=4</code> and run it again.</p></div>
    </section>

    ${isAdmin ? html`
      <section class="card">
        <header class="card-head"><div><h2>Administration tools</h2><p class="muted">Protected by your Registra administrator session (Nginx <code>auth_request</code>)</p></div></header>
        <div class="tool-grid">
          <a class="tool" href="/grafana/" target="_blank" rel="noopener">${icon('activity')}<span><strong>Grafana</strong><span class="muted">Dashboards for requests, latency, memory and database</span></span>${icon('external')}</a>
          <a class="tool" href="/prometheus/" target="_blank" rel="noopener">${icon('gauge')}<span><strong>Prometheus</strong><span class="muted">Metrics, scrape targets and alert rules</span></span>${icon('external')}</a>
          <a class="tool" href="/adminer/?pgsql=db&amp;username=sis&amp;db=sis" target="_blank" rel="noopener">${icon('database')}<span><strong>Adminer</strong><span class="muted">Browse the PostgreSQL database</span></span>${icon('external')}</a>
        </div>
      </section>` : ''}`);

  async function load() {
    const [status, edge] = await Promise.all([
      api('/system/status'),
      fetch('/healthz', { cache: 'no-store' }).then((r) => r.ok).catch(() => false),
    ]);
    if (!ctx.isActive()) return;
    const { instance: inst, services: s, apiReplicas } = status;
    const pg = s.postgres;
    const rd = s.redis;
    const pr = s.prometheus;
    const gf = s.grafana;
    const replicasUp = apiReplicas.filter((r) => r.up).length;
    const targets = pr.targets || [];

    setHtml($('#topology', ctx.el), html`
      <section class="card topology">
        <header class="card-head"><div><h2>Request path</h2><p class="muted">How a browser request reaches the data</p></div></header>
        <ol class="topo">
          <li class="topo-node up"><strong>Browser</strong><span>you</span></li>
          <li class="topo-node ${edge ? 'up' : 'down'}"><strong>Nginx proxy</strong><span>:8080 · only published port</span></li>
          <li class="topo-node ${replicasUp ? 'up' : 'down'}"><strong>API × ${apiReplicas.length || '?'}</strong><span>${replicasUp} healthy replica${replicasUp === 1 ? '' : 's'}</span></li>
          <li class="topo-node ${pg.status === 'up' && rd.status === 'up' ? 'up' : 'down'}"><strong>PostgreSQL + Redis</strong><span>internal network only</span></li>
        </ol>
      </section>`);

    setHtml($('#instance', ctx.el), html`
      <section class="card instance-card">
        <div class="instance-id">
          <span class="service-icon">${icon('server')}</span>
          <div>
            <p class="muted">This page's data was served by API container</p>
            <h2 class="mono">${inst.hostname}</h2>
          </div>
        </div>
        <dl class="kv kv-row">
          <div><dt>Uptime</dt><dd>${fmtDuration(inst.uptimeSeconds)}</dd></div>
          <div><dt>Memory (RSS)</dt><dd>${fmtBytes(inst.memory.rssBytes)}</dd></div>
          <div><dt>Heap used</dt><dd>${fmtBytes(inst.memory.heapUsedBytes)}</dd></div>
          <div><dt>Node.js</dt><dd>${inst.node}</dd></div>
          <div><dt>Process</dt><dd>PID ${inst.pid}</dd></div>
          <div><dt>Kernel</dt><dd>${inst.platform}</dd></div>
        </dl>
      </section>`);

    setHtml($('#services', ctx.el), html`
      ${serviceCard({
        name: 'Nginx reverse proxy', image: 'nginx-unprivileged:1.30-alpine', iconName: 'layers', up: edge,
        rows: [['Role', 'Static files, load balancing'], ['Listens on', 'localhost:8080'], ['Rate limits', 'API 30 r/s · login 10 r/min']],
      })}
      ${serviceCard({
        name: 'API replicas', image: 'sis/api (Node.js)', iconName: 'server', up: replicasUp > 0,
        rows: apiReplicas.length
          ? apiReplicas.map((r) => [r.instance.replace(':3000', ''), r.up ? 'up' : 'down'])
          : [['Replicas', 'Waiting for Prometheus discovery']],
        note: 'Discovered automatically through Docker DNS',
      })}
      ${serviceCard({
        name: 'PostgreSQL', image: 'postgres:17.12-alpine', iconName: 'database', up: pg.status === 'up',
        rows: pg.status === 'up'
          ? [['Version', pg.version], ['Database size', fmtBytes(pg.sizeBytes)], ['Connections', fmtNumber(pg.connections)],
            ['Rows', `${fmtNumber(pg.rows.students)} students · ${fmtNumber(pg.rows.enrollments)} results`],
            ['Uptime', fmtDuration(pg.uptimeSeconds)], ['Query latency', ms(pg.latencyMs)]]
          : [['Error', pg.error]],
      })}
      ${serviceCard({
        name: 'Redis', image: 'redis:7.4-alpine', iconName: 'zap', up: rd.status === 'up',
        rows: rd.status === 'up'
          ? [['Version', rd.version], ['Memory used', fmtBytes(rd.usedMemoryBytes)], ['Keys', fmtNumber(rd.keys)],
            ['Cache hit rate', rd.hitRate === null ? '—' : `${rd.hitRate}%`], ['Clients', fmtNumber(rd.connectedClients)],
            ['Latency', ms(rd.latencyMs)]]
          : [['Error', rd.error]],
      })}
      ${serviceCard({
        name: 'Prometheus', image: 'prom/prometheus:v3.17.0', iconName: 'gauge', up: pr.status === 'up',
        rows: pr.status === 'up'
          ? [['Scrape targets', `${targets.filter((t) => t.up).length} of ${targets.length} up`],
            ...[...new Set(targets.map((t) => t.job))].map((job) => {
              const jobTargets = targets.filter((t) => t.job === job);
              return [job, `${jobTargets.filter((t) => t.up).length}/${jobTargets.length} up`];
            })]
          : [['Error', pr.error]],
      })}
      ${serviceCard({
        name: 'Grafana', image: 'grafana/grafana:13.4.0', iconName: 'activity', up: gf.status === 'up',
        rows: gf.status === 'up'
          ? [['Version', gf.version], ['Database', gf.database], ['Latency', ms(gf.latencyMs)]]
          : [['Error', gf.error]],
        note: `Checked ${fmtDateTime(status.checkedAt)}`,
      })}`);
  }

  async function runLoadTest() {
    const n = Number($('#lbCount', ctx.el).value);
    const btn = $('#lbRun', ctx.el);
    btn.disabled = true;
    setHtml($('#lbResult', ctx.el), html`<p class="muted">Sending ${n} requests…</p>`);
    const counts = new Map();
    let failed = 0;
    const started = performance.now();
    // 5 concurrent workers, like several users at the same time
    let next = 0;
    const worker = async () => {
      while (next < n) {
        next++;
        try {
          const r = await fetch('/api/system/whoami', { credentials: 'same-origin', cache: 'no-store' });
          const host = r.headers.get('X-Served-By') || 'unknown';
          if (r.ok) counts.set(host, (counts.get(host) || 0) + 1);
          else failed++;
        } catch {
          failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    const elapsed = Math.round(performance.now() - started);
    btn.disabled = false;
    if (!ctx.isActive()) return;

    const data = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([label, value]) => ({
      label, value, tip: `${label}: ${value} of ${n} requests (${Math.round((value / n) * 100)}%)`,
    }));
    setHtml($('#lbResult', ctx.el), html`
      <p><strong>${n - failed}</strong> of ${n} requests succeeded in ${elapsed} ms across
        <strong>${data.length}</strong> container${data.length === 1 ? '' : 's'}${failed ? html` · <span class="text-critical">${failed} failed</span>` : ''}.</p>
      <div id="lbChart" class="chart-body"></div>`);
    barChart($('#lbChart', ctx.el), { data, label: 'Requests per API container' });
  }

  $('#refreshBtn', ctx.el).addEventListener('click', () => load().catch((e) => toast(e.message, 'error')));
  $('#lbRun', ctx.el).addEventListener('click', runLoadTest);
  const auto = $('#autoRefresh', ctx.el);
  const schedule = () => {
    clearInterval(timer);
    if (auto.checked) timer = setInterval(() => { if (ctx.isActive()) load().catch(() => {}); }, 10_000);
  };
  auto.addEventListener('change', schedule);
  await load();
  schedule();
}
