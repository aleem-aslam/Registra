// Application shell, hash router and session handling.
import { api } from './api.js';
import { html, setHtml, icon, $, $$, toast, ROLE_LABELS, errorState, skeleton, initials, logoMark } from './ui.js';
import { renderLogin } from './views/login.js';
import { renderDashboard } from './views/dashboard.js';
import { renderStudents } from './views/students.js';
import { renderStudentDetail } from './views/student-detail.js';
import { renderCourses } from './views/courses.js';
import { renderDepartments } from './views/departments.js';
import { renderUsers } from './views/users.js';
import { renderAudit } from './views/audit.js';
import { renderSystem } from './views/system.js';
import { renderAccount } from './views/account.js';

const state = { user: null, config: { version: '' }, servedBy: '' };

const NAV = [
  { group: 'Overview', items: [{ path: '/dashboard', label: 'Dashboard', icon: 'dashboard' }] },
  {
    group: 'Academics',
    items: [
      { path: '/students', label: 'Students', icon: 'students' },
      { path: '/courses', label: 'Courses', icon: 'book' },
      { path: '/departments', label: 'Departments', icon: 'building' },
    ],
  },
  {
    group: 'Administration',
    roles: ['admin'],
    items: [
      { path: '/users', label: 'Users & roles', icon: 'shield' },
      { path: '/audit', label: 'Audit log', icon: 'list' },
    ],
  },
  { group: 'Infrastructure', roles: ['admin'], items: [{ path: '/system', label: 'System status', icon: 'server' }] },
];

const ROUTES = [
  { path: '/dashboard', title: 'Dashboard', view: renderDashboard },
  { path: '/students', title: 'Students', view: renderStudents },
  { path: '/students/:id', title: 'Student profile', view: renderStudentDetail, nav: '/students' },
  { path: '/courses', title: 'Courses', view: renderCourses },
  { path: '/departments', title: 'Departments', view: renderDepartments },
  { path: '/users', title: 'Users & roles', view: renderUsers, roles: ['admin'] },
  { path: '/audit', title: 'Audit log', view: renderAudit, roles: ['admin'] },
  { path: '/system', title: 'System status', view: renderSystem, roles: ['admin'] },
  { path: '/account', title: 'My account', view: renderAccount },
];

let cleanups = [];

function parseHash() {
  const hash = location.hash.replace(/^#/, '') || '/dashboard';
  const [path, query = ''] = hash.split('?');
  return { path: path || '/dashboard', query: Object.fromEntries(new URLSearchParams(query)) };
}

function matchRoute(path) {
  for (const route of ROUTES) {
    const keys = [];
    const pattern = new RegExp(`^${route.path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
    const m = path.match(pattern);
    if (m) return { route, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

export function navigate(path) {
  location.hash = `#${path}`;
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('sis.theme', theme); } catch { /* ignore */ }
  const btn = $('#themeToggle');
  if (btn) setHtml(btn, icon(theme === 'dark' ? 'sun' : 'moon'));
  window.dispatchEvent(new CustomEvent('sis:theme'));
}

function renderShell() {
  const user = state.user;
  const app = $('#app');
  const theme = document.documentElement.getAttribute('data-theme');
  setHtml(app, html`
    <div class="shell">
      <aside class="sidebar" id="sidebar">
        <a class="brand" href="#/dashboard">
          ${logoMark()}
          <span class="brand-text"><strong>Registra</strong><span>Student records</span></span>
        </a>
        <nav class="nav" aria-label="Main">
          ${NAV.filter((g) => !g.roles || g.roles.includes(user.role)).map((g) => html`
            <div class="nav-group">
              <p class="nav-heading">${g.group}</p>
              ${g.items.map((item) => html`<a class="nav-link" href="#${item.path}" data-nav="${item.path}">${icon(item.icon)}<span>${item.label}</span></a>`)}
            </div>`)}
        </nav>
        <div class="sidebar-foot">
          ${user.role === 'admin' ? html`
            <span class="live-dot" aria-hidden="true"></span>
            <span>Served by <code id="servedBy">${state.servedBy || '…'}</code></span>` : ''}
          <span class="muted">Registra ${state.config.version}</span>
        </div>
      </aside>
      <div class="sidebar-scrim" id="scrim"></div>
      <div class="main">
        <header class="topbar">
          <button class="btn-icon only-mobile" id="menuToggle" aria-label="Open navigation">${icon('menu')}</button>
          <h1 class="page-title" id="pageTitle"></h1>
          <form class="global-search" id="globalSearch" role="search">
            ${icon('search')}
            <input type="search" name="q" placeholder="Find a student by name or enrollment no." aria-label="Search students" autocomplete="off">
          </form>
          <button class="btn-icon" id="themeToggle" aria-label="Toggle dark mode" title="Toggle dark mode">${icon(theme === 'dark' ? 'sun' : 'moon')}</button>
          <a class="user-chip" href="#/account" title="My account">
            <span class="avatar avatar-sm">${initials(...user.fullName.split(' '))}</span>
            <span class="user-meta"><strong>${user.fullName}</strong><span>${ROLE_LABELS[user.role]}</span></span>
          </a>
          <button class="btn-icon" id="logoutBtn" aria-label="Sign out" title="Sign out">${icon('logout')}</button>
        </header>
        <main id="view" class="view" tabindex="-1"></main>
      </div>
    </div>`);

  $('#themeToggle').addEventListener('click', () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
  $('#logoutBtn').addEventListener('click', logout);
  $('#globalSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.elements.q.value.trim();
    navigate(`/students${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    e.target.reset();
  });
  const sidebar = $('#sidebar');
  const toggleMenu = (open) => {
    sidebar.classList.toggle('open', open);
    $('#scrim').classList.toggle('open', open);
  };
  $('#menuToggle').addEventListener('click', () => toggleMenu(true));
  $('#scrim').addEventListener('click', () => toggleMenu(false));
  sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) toggleMenu(false); });
}

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch { /* session may already be gone */ }
  state.user = null;
  toast('You have been signed out', 'info');
  navigate('/login');
}

async function router() {
  cleanups.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  cleanups = [];
  $('#tooltip').hidden = true;

  const { path, query } = parseHash();

  if (!state.user) {
    if (path !== '/login') {
      const next = location.hash.replace(/^#/, '');
      location.replace(`#/login?next=${encodeURIComponent(next)}`);
      return;
    }
    renderLogin($('#app'), {
      config: state.config,
      next: query.next,
      onLogin(user) {
        state.user = user;
        renderShell();
        const target = query.next && query.next.startsWith('/') && !query.next.startsWith('/login') ? query.next : '/dashboard';
        // A plain path (not a hash route) such as /grafana/ is a real page
        if (/^\/(grafana|prometheus|adminer)\//.test(target)) location.href = target;
        else navigate(target);
      },
    });
    document.title = 'Sign in · Registra';
    return;
  }

  if (path === '/login') {
    navigate('/dashboard');
    return;
  }
  if (!$('.shell')) renderShell();

  const view = $('#view');
  const match = matchRoute(path);
  const navPath = match ? match.route.nav || match.route.path : '';
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === navPath));

  const container = document.createElement('div');
  container.className = 'view-inner';
  view.replaceChildren(container);
  view.scrollTop = 0;
  window.scrollTo(0, 0);

  if (!match) {
    $('#pageTitle').textContent = 'Not found';
    setHtml(container, errorState({ message: 'This page does not exist.' }));
    return;
  }
  if (match.route.roles && !match.route.roles.includes(state.user.role)) {
    $('#pageTitle').textContent = 'Access denied';
    setHtml(container, errorState({ message: 'Your role does not have access to this page.' }));
    return;
  }

  $('#pageTitle').textContent = match.route.title;
  document.title = `${match.route.title} · Registra`;
  setHtml(container, skeleton());

  const ctx = {
    el: container,
    params: match.params,
    query,
    user: state.user,
    navigate,
    setTitle(title) {
      $('#pageTitle').textContent = title;
      document.title = `${title} · Registra`;
    },
    /** Updates the URL query without re-rendering the view. */
    replaceQuery(params) {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v !== '' && v !== undefined && v !== null) p.set(k, v);
      const s = p.toString();
      history.replaceState(null, '', `#${path}${s ? `?${s}` : ''}`);
    },
    onCleanup(fn) { cleanups.push(fn); },
    isActive: () => container.isConnected,
  };

  try {
    await match.route.view(ctx);
  } catch (err) {
    if (container.isConnected && err.status !== 401) setHtml(container, errorState(err));
  }
}

async function boot() {
  window.addEventListener('sis:served-by', (e) => {
    state.servedBy = e.detail;
    const el = $('#servedBy');
    if (el) el.textContent = e.detail;
  });
  window.addEventListener('sis:unauthorized', () => {
    if (!state.user) return;
    state.user = null;
    toast('Your session has ended. Please sign in again.', 'info');
    navigate('/login');
  });

  try {
    state.config = await api('/config');
  } catch { /* keep defaults */ }
  try {
    const me = await api('/auth/me');
    state.user = me.user;
  } catch {
    state.user = null;
  }

  window.addEventListener('hashchange', router);
  router();
}

boot();
