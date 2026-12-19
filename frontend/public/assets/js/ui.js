// Shared UI helpers: safe HTML templating, icons, toasts, dialogs, formatting.

// ---------------------------------------------------------------------------
// Safe templating: every interpolated value is HTML-escaped unless it is
// produced by html`` itself or wrapped in raw().
// ---------------------------------------------------------------------------
class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const raw = (s) => new SafeHtml(String(s));

/** The Registra mark: an R signed above a ruled line, like a name on a transcript. */
export const logoMark = (size = '') => raw(`<svg class="brand-mark${size ? ` brand-mark-${size}` : ''}" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect class="logo-tile" width="32" height="32" rx="8"/><path class="logo-glyph" d="M11 7v14M11 7h5.5a4 4 0 0 1 0 8H11M15.5 15l5 6"/><path class="logo-rule" d="M9 24.5h14"/></svg>`);

function renderValue(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof SafeHtml) return v.value;
  if (Array.isArray(v)) return v.map(renderValue).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += renderValue(v) + strings[i + 1]; });
  return new SafeHtml(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function setHtml(el, content) {
  el.innerHTML = renderValue(content);
}

// ---------------------------------------------------------------------------
// Icons (24px stroke icons, drawn for this project)
// ---------------------------------------------------------------------------
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  students: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/><path d="M8 7h8M8 11h6"/>',
  building: '<path d="M4 21V5l8-3 8 3v16"/><path d="M2 21h20M9 21v-4h6v4M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.7-4.3L4 8"/><path d="M4 3v5h5M4 13a8 8 0 0 0 14.7 4.3L20 16"/><path d="M20 21v-5h-5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  database: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  gauge: '<path d="M4 18a9 9 0 1 1 16 0"/><path d="m12 14 4-5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
};

export function icon(name, cls = '') {
  return raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`);
}

// ---------------------------------------------------------------------------
// Toast notifications
// ---------------------------------------------------------------------------
export function toast(message, type = 'success', timeout = 4000) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  setHtml(el, html`${icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check')}<span>${message}</span>`);
  box.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 250);
  }, timeout);
}

// ---------------------------------------------------------------------------
// Modal dialogs (native <dialog>)
// ---------------------------------------------------------------------------

/**
 * Opens a dialog. `body` is html``; `onSubmit(form, dialog)` runs when the
 * form is submitted and should return true to close the dialog.
 */
export function openModal({ title, body, submitLabel = 'Save', cancelLabel = 'Cancel', onSubmit, size = 'md', danger = false, hideSubmit = false }) {
  const dialog = document.createElement('dialog');
  dialog.className = `modal modal-${size}`;
  setHtml(dialog, html`
    <form class="modal-form" novalidate>
      <header class="modal-head">
        <h2>${title}</h2>
        <button type="button" class="btn-icon" data-close aria-label="Close">${icon('x')}</button>
      </header>
      <div class="modal-body">${body}</div>
      <div class="form-alert" role="alert" hidden></div>
      <footer class="modal-foot">
        <button type="button" class="btn btn-secondary" data-close>${cancelLabel}</button>
        ${hideSubmit ? '' : html`<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${submitLabel}</button>`}
      </footer>
    </form>`);
  document.body.appendChild(dialog);
  const form = $('form', dialog);

  const close = () => {
    dialog.close();
    dialog.remove();
  };
  $$('[data-close]', dialog).forEach((b) => b.addEventListener('click', close));
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return close();
    const submit = $('button[type=submit]', form);
    clearFormErrors(form);
    if (submit) submit.disabled = true;
    try {
      const done = await onSubmit(form, dialog);
      if (done !== false) close();
    } catch (err) {
      showFormErrors(form, err);
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  dialog.showModal();
  const first = $('input:not([type=hidden]):not([disabled]), select, textarea', form);
  if (first) first.focus();
  return { dialog, form, close };
}

export function confirmDialog({ title, message, confirmLabel = 'Delete', danger = true }) {
  return new Promise((resolve) => {
    let confirmed = false;
    const { dialog } = openModal({
      title,
      body: html`<p class="confirm-text">${message}</p>`,
      submitLabel: confirmLabel,
      danger,
      size: 'sm',
      onSubmit: () => {
        confirmed = true;
        return true;
      },
    });
    dialog.addEventListener('close', () => resolve(confirmed));
  });
}

export function clearFormErrors(form) {
  $$('.field-error', form).forEach((el) => el.remove());
  $$('.invalid', form).forEach((el) => el.classList.remove('invalid'));
  const alert = $('.form-alert', form);
  if (alert) alert.hidden = true;
}

/** Shows API validation errors next to their fields and a summary message. */
export function showFormErrors(form, err) {
  const details = err.details || {};
  let shown = 0;
  for (const [field, message] of Object.entries(details)) {
    const input = form.elements[field];
    if (!input || !input.closest) continue;
    input.classList.add('invalid');
    const holder = input.closest('.field') || input.parentElement;
    const p = document.createElement('p');
    p.className = 'field-error';
    p.textContent = message;
    holder.appendChild(p);
    shown++;
  }
  const alert = $('.form-alert', form);
  if (alert) {
    const extra = Object.entries(details).filter(([f]) => !form.elements[f]).map(([, m]) => m);
    alert.textContent = [err.message, ...extra].join(' · ');
    alert.hidden = false;
  }
  if (!shown && !alert) toast(err.message, 'error');
  const firstInvalid = $('.invalid', form);
  if (firstInvalid) firstInvalid.focus();
}

/** Form values as an object (empty strings kept so the API can clear fields). */
export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else out[el.name] = el.value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
const numberFmt = new Intl.NumberFormat('en-US');
export const fmtNumber = (n) => (n === null || n === undefined ? '—' : numberFmt.format(n));
export const fmtCgpa = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2));
export const fmtPct = (n, digits = 0) => (n === null || n === undefined ? '—' : `${Number(n).toFixed(digits)}%`);

export function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtRelative(value) {
  if (!value) return 'never';
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      const n = Math.round(seconds / size);
      return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
    }
  }
  return `${seconds} seconds ago`;
}

export function fmtBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${seconds % 60}s`;
  return `${seconds}s`;
}

export const initials = (first = '', last = '') => `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// ---------------------------------------------------------------------------
// Small shared fragments
// ---------------------------------------------------------------------------
export const STATUS_LABELS = { active: 'Active', graduated: 'Graduated', suspended: 'Suspended', withdrawn: 'Withdrawn' };
export const ROLE_LABELS = { admin: 'Administrator', staff: 'Staff', viewer: 'Viewer' };

export function statusBadge(status) {
  return html`<span class="badge badge-${status}"><span class="badge-dot"></span>${STATUS_LABELS[status] || status}</span>`;
}

export function standingBadge(standing) {
  if (!standing) return '';
  const map = { Excellent: 'good', Good: 'good', Satisfactory: 'neutral', Probation: 'critical' };
  const kind = map[standing] || 'neutral';
  return html`<span class="pill pill-${kind}">${kind === 'critical' ? icon('alert') : kind === 'good' ? icon('check') : ''}${standing}</span>`;
}

export function emptyState(title, message, action = '') {
  return html`<div class="empty-state">${icon('search')}<h3>${title}</h3><p>${message}</p>${action}</div>`;
}

export function errorState(err) {
  return html`<div class="empty-state error-state">${icon('alert')}<h3>Something went wrong</h3><p>${err.message || String(err)}</p></div>`;
}

export const skeleton = (rows = 6) => html`<div class="skeleton">${Array.from({ length: rows }, () => html`<div class="skeleton-line"></div>`)}</div>`;

export function can(user, ...roles) {
  return Boolean(user && roles.includes(user.role));
}

/** Current academic term label, e.g. "Fall 2026" (Fall = Aug–Dec, Spring = Jan–Jul). */
export function currentTerm(date = new Date()) {
  return `${date.getMonth() >= 7 ? 'Fall' : 'Spring'} ${date.getFullYear()}`;
}

/** Pagination control. */
export function pager({ page, pageSize, total }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return html`
    <div class="pager">
      <span class="muted">Showing <strong>${fmtNumber(from)}–${fmtNumber(to)}</strong> of <strong>${fmtNumber(total)}</strong></span>
      <div class="pager-controls">
        <button class="btn btn-secondary btn-sm" data-page="${page - 1}" ${page <= 1 ? raw('disabled') : ''} aria-label="Previous page">${icon('chevronLeft')}</button>
        <span class="pager-pos">Page ${page} of ${pages}</span>
        <button class="btn btn-secondary btn-sm" data-page="${page + 1}" ${page >= pages ? raw('disabled') : ''} aria-label="Next page">${icon('chevronRight')}</button>
      </div>
    </div>`;
}

/** Shows the shared tooltip for elements with data-tip inside `root`. */
export function attachTooltips(root) {
  const tip = $('#tooltip');
  const show = (target, x, y) => {
    tip.textContent = target.dataset.tip;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let left = x + 14;
    let top = y - r.height - 10;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top < 8) top = y + 16;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };
  root.addEventListener('mousemove', (e) => {
    const target = e.target.closest('[data-tip]');
    if (target && root.contains(target)) show(target, e.clientX, e.clientY);
    else tip.hidden = true;
  });
  root.addEventListener('mouseleave', () => { tip.hidden = true; });
  root.addEventListener('focusin', (e) => {
    const target = e.target.closest('[data-tip]');
    if (!target) return;
    const r = target.getBoundingClientRect();
    show(target, r.left + r.width / 2, r.top);
  });
  root.addEventListener('focusout', () => { tip.hidden = true; });
}
