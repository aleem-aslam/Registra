import { api } from '../api.js';
import {
  html, setHtml, $, toast, formValues, clearFormErrors, showFormErrors, fmtDateTime, ROLE_LABELS, initials,
} from '../ui.js';

export async function renderAccount(ctx) {
  const me = await api('/auth/me');
  if (!ctx.isActive()) return;
  const u = me.user;

  setHtml(ctx.el, html`
    <div class="split">
      <section class="card">
        <header class="card-head"><div><h2>Profile</h2></div></header>
        <div class="person person-lg">
          <span class="avatar avatar-lg">${initials(...u.fullName.split(' '))}</span>
          <div><h3>${u.fullName}</h3><p class="muted mono">${u.username}</p></div>
        </div>
        <dl class="details">
          <dt>Role</dt><dd><span class="role role-${u.role}">${ROLE_LABELS[u.role]}</span></dd>
          <dt>Last sign-in</dt><dd>${fmtDateTime(u.lastLoginAt)}</dd>
          <dt>Account created</dt><dd>${fmtDateTime(u.createdAt)}</dd>
          <dt>Session expires</dt><dd>${fmtDateTime(me.sessionExpiresAt)}</dd>
        </dl>
      </section>
      <section class="card">
        <header class="card-head"><div><h2>Change password</h2><p class="muted">At least 8 characters, including letters and numbers</p></div></header>
        <form id="pwForm" class="stack" novalidate>
          <div class="field"><label>Current password<input type="password" name="current_password" autocomplete="current-password" required></label></div>
          <div class="field"><label>New password<input type="password" name="new_password" autocomplete="new-password" required minlength="8"></label></div>
          <div class="field"><label>Confirm new password<input type="password" name="confirm_password" autocomplete="new-password" required></label></div>
          <p class="form-alert" role="alert" hidden></p>
          <div><button class="btn btn-primary" type="submit">Update password</button></div>
        </form>
      </section>
    </div>`);

  const form = $('#pwForm', ctx.el);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    const v = formValues(form);
    if (v.new_password !== v.confirm_password) {
      showFormErrors(form, { message: 'Please correct the highlighted fields', details: { confirm_password: 'Passwords do not match' } });
      return;
    }
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    try {
      await api('/auth/change-password', { method: 'POST', body: { current_password: v.current_password, new_password: v.new_password } });
      form.reset();
      toast('Password updated');
    } catch (err) {
      showFormErrors(form, err);
    } finally {
      btn.disabled = false;
    }
  });
}
