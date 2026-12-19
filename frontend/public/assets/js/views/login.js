import { api } from '../api.js';
import { html, setHtml, $, logoMark } from '../ui.js';

export function renderLogin(root, { onLogin }) {
  setHtml(root, html`
    <div class="login-page">
      <section class="login-panel">
        <div class="login-brand">
          ${logoMark('lg')}
          <div>
            <h1>Registra</h1>
            <p class="muted">Sign in to manage student records and academic results</p>
          </div>
        </div>
        <form class="login-form" id="loginForm" novalidate>
          <div class="field">
            <label for="username">Username</label>
            <input id="username" name="username" autocomplete="username" required maxlength="50">
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required maxlength="200">
          </div>
          <p class="form-alert" id="loginError" role="alert" hidden></p>
          <button class="btn btn-primary btn-block" type="submit">Sign in</button>
        </form>
        <p class="login-help muted">No account yet? Accounts are created by your system administrator.</p>
      </section>
      <aside class="login-aside" aria-hidden="true">
        <div class="login-aside-inner">
          <h2>Records, results and CGPA for the registrar's office</h2>
          <p class="login-aside-sub">Every mark entered once, every transcript consistent across departments</p>
          <figure class="sheet">
            <header class="sheet-head">
              <div><strong>Areeba Khan</strong><span class="mono">01-134229-001</span></div>
              <div class="sheet-meta"><span>Software Engineering</span><span>Semester 7</span></div>
            </header>
            <div class="sheet-term">
              <div class="sheet-term-head"><span>Spring 2026</span><span>SGPA <strong>3.84</strong></span></div>
              <div class="sheet-row"><span class="mono">SEN-710</span><span>Software Project Management</span><span class="num">3</span><span class="grade grade-top">A</span></div>
              <div class="sheet-row"><span class="mono">SEN-720</span><span>Software Quality Engineering</span><span class="num">3</span><span class="grade grade-top">A-</span></div>
            </div>
            <div class="sheet-term">
              <div class="sheet-term-head"><span>Fall 2025</span><span>SGPA <strong>3.86</strong></span></div>
              <div class="sheet-row"><span class="mono">SEN-610</span><span>Software Architecture</span><span class="num">4</span><span class="grade grade-top">A</span></div>
              <div class="sheet-row"><span class="mono">SEN-620</span><span>Human Computer Interaction</span><span class="num">3</span><span class="grade grade-top">A-</span></div>
            </div>
            <footer class="sheet-foot"><span>Credits completed <strong>41</strong></span><span>CGPA <strong>3.88</strong></span></footer>
            <span class="sheet-stamp">Result declared</span>
          </figure>
        </div>
      </aside>
    </div>`);

  const form = $('#loginForm', root);
  const error = $('#loginError', root);
  root.querySelectorAll('[data-user]').forEach((b) => b.addEventListener('click', () => {
    form.elements.username.value = b.dataset.user;
    form.elements.password.focus();
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    const username = form.elements.username.value.trim();
    const password = form.elements.password.value;
    if (!username || !password) {
      error.textContent = 'Enter your username and password';
      error.hidden = false;
      return;
    }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
      const { user } = await api('/auth/login', { method: 'POST', body: { username, password } });
      onLogin(user);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      form.elements.password.value = '';
      form.elements.password.focus();
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  });
  form.elements.username.focus();
}
