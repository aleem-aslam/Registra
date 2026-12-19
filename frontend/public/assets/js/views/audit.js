import { api, qs } from '../api.js';
import { html, raw, setHtml, $, $$, fmtDateTime, fmtRelative, pager, emptyState, formValues } from '../ui.js';

const ACTION_LABELS = {
  create: 'Created', update: 'Updated', delete: 'Deleted', login: 'Signed in', logout: 'Signed out',
  login_failed: 'Failed sign-in', import: 'Imported', export: 'Exported', seed: 'Seeded', password_change: 'Changed password',
};

/** One-line human description of an audit entry. */
export function describeAudit(a) {
  const d = a.details || {};
  const target = d.name ? `${d.name} (${d.enrollment_no})` : d.enrollment_no || d.code || d.username || (a.entity_id ? `#${a.entity_id}` : '');
  switch (a.action) {
    case 'login': return 'Signed in';
    case 'logout': return 'Signed out';
    case 'login_failed': return `Failed sign-in attempt for "${d.username || 'unknown'}"`;
    case 'import': return `Imported students: ${d.inserted} added, ${d.updated} updated`;
    case 'export': return `Exported ${d.rows} student records to CSV`;
    case 'seed': return `Database initialised with ${d.students} students`;
    case 'password_change': return 'Changed their password';
    default: {
      if (a.entity === 'enrollment') {
        const course = d.course || d.code || 'a course';
        const who = d.enrollment_no || 'a student';
        if (a.action === 'create') return `Registered ${course} for ${who}${d.term ? ` (${d.term})` : ''}`;
        if (a.action === 'update') return `Updated the ${course} result of ${who}`;
        if (a.action === 'delete') return `Removed ${course} from ${who}'s record`;
      }
      return `${ACTION_LABELS[a.action] || a.action} ${a.entity} ${target}`.trim();
    }
  }
}

/** Who performed the action ("anonymous" for failed sign-ins). */
export const auditActor = (a) => a.username || (a.action === 'login_failed' ? 'anonymous' : 'system');

function changesSummary(details) {
  if (!details || !details.changes) return '';
  return Object.entries(details.changes)
    .map(([field, [from, to]]) => `${field.replace(/_/g, ' ')}: ${from ?? '—'} → ${to ?? '—'}`)
    .join(' · ');
}

export async function renderAudit(ctx) {
  const f = {
    entity: ctx.query.entity || '', action: ctx.query.action || '', username: ctx.query.username || '',
    page: Number(ctx.query.page) || 1,
  };

  async function load() {
    ctx.replaceQuery({ ...f, page: f.page > 1 ? f.page : '' });
    const res = await api(`/audit${qs({ ...f, pageSize: 25 })}`);
    if (!ctx.isActive()) return;
    const opt = (list, value) => list.map((v) => html`<option ${v === value ? raw('selected') : ''}>${v}</option>`);

    setHtml(ctx.el, html`
      <div class="page-head">
        <div><h2 class="page-heading">Audit log</h2><p class="muted">Every sign-in and data change, with who made it and when</p></div>
      </div>
      <section class="card">
        <form class="filters" id="filters">
          <select name="entity" aria-label="Record type"><option value="">All record types</option>${opt(res.facets.entities, f.entity)}</select>
          <select name="action" aria-label="Action"><option value="">All actions</option>${opt(res.facets.actions, f.action)}</select>
          <select name="username" aria-label="User"><option value="">All users</option>${opt(res.facets.usernames, f.username)}</select>
        </form>
        ${res.data.length ? html`
          <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Description</th><th>IP address</th></tr></thead>
            <tbody>${res.data.map((a) => html`
              <tr>
                <td title="${fmtDateTime(a.created_at)}">${fmtRelative(a.created_at)}<div class="sub">${fmtDateTime(a.created_at)}</div></td>
                <td class="mono">${auditActor(a)}</td>
                <td><span class="action action-${a.action}">${ACTION_LABELS[a.action] || a.action}</span></td>
                <td>${describeAudit(a)}${changesSummary(a.details) ? html`<div class="sub">${changesSummary(a.details)}</div>` : ''}</td>
                <td class="mono sub">${a.ip_address || '—'}</td>
              </tr>`)}</tbody>
          </table>
          </div>
          ${pager(res)}` : emptyState('No entries', 'No audit entries match these filters.')}
      </section>`);

    $$('select', ctx.el).forEach((s) => s.addEventListener('change', () => {
      Object.assign(f, formValues($('#filters', ctx.el)), { page: 1 });
      load();
    }));
    $$('[data-page]', ctx.el).forEach((b) => b.addEventListener('click', () => {
      f.page = Number(b.dataset.page);
      load();
    }));
  }
  await load();
}
