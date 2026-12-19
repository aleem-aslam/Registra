import { api } from '../api.js';
import {
  html, raw, setHtml, icon, $$, $, toast, openModal, confirmDialog, formValues, fmtRelative, fmtDate,
  ROLE_LABELS, initials,
} from '../ui.js';

const ROLE_HELP = {
  admin: 'Full access, including users, catalog and admin tools',
  staff: 'Manage students, course registrations and results',
  viewer: 'Read-only access to records and reports',
};

function openUserForm(user, onSaved) {
  const u = user || { role: 'staff', isActive: true };
  openModal({
    title: user ? `Edit ${user.username}` : 'Add user',
    submitLabel: user ? 'Save changes' : 'Create user',
    body: html`
      <div class="form-grid">
        <div class="field"><label>Username<input name="username" value="${u.username || ''}" required maxlength="30" autocomplete="off"></label></div>
        <div class="field"><label>Full name<input name="full_name" value="${u.fullName || ''}" required maxlength="100"></label></div>
        <div class="field span-2"><label>Role<select name="role">
          ${Object.entries(ROLE_LABELS).map(([v, l]) => html`<option value="${v}" ${u.role === v ? raw('selected') : ''}>${l}: ${ROLE_HELP[v]}</option>`)}
        </select></label></div>
        <div class="field span-2"><label>${user ? 'New password (leave empty to keep the current one)' : 'Password'}
          <input name="password" type="password" ${user ? '' : raw('required')} minlength="8" maxlength="128" autocomplete="new-password"></label>
          <p class="hint">At least 8 characters, including letters and numbers</p></div>
        <div class="field span-2"><label class="check"><input type="checkbox" name="is_active" ${u.isActive ? raw('checked') : ''}> Account is active</label></div>
      </div>`,
    async onSubmit(form) {
      const body = formValues(form);
      if (user) await api(`/users/${user.id}`, { method: 'PUT', body });
      else await api('/users', { method: 'POST', body });
      toast(user ? 'User updated' : 'User created');
      onSaved();
      return true;
    },
  });
}

export async function renderUsers(ctx) {
  async function load() {
    const { data } = await api('/users');
    if (!ctx.isActive()) return;
    setHtml(ctx.el, html`
      <div class="page-head">
        <div><h2 class="page-heading">Users &amp; roles</h2><p class="muted">Role-based access control for ${data.length} accounts</p></div>
        <div class="page-actions"><button class="btn btn-primary" id="addBtn">${icon('plus')}Add user</button></div>
      </div>
      <div class="role-grid">
        ${Object.entries(ROLE_LABELS).map(([role, label]) => html`
          <div class="card role-card"><h3>${label}</h3><p class="muted">${ROLE_HELP[role]}</p>
            <strong>${data.filter((u) => u.role === role).length}</strong> <span class="muted">accounts</span></div>`)}
      </div>
      <section class="card">
        <div class="table-wrap">
        <table class="table">
          <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Created</th><th class="actions-col"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>${data.map((u) => html`
            <tr>
              <td><div class="person"><span class="avatar">${initials(...u.fullName.split(' '))}</span>
                <div><strong>${u.fullName}</strong><div class="sub mono">${u.username}${u.id === ctx.user.id ? ' (you)' : ''}</div></div></div></td>
              <td><span class="role role-${u.role}">${ROLE_LABELS[u.role]}</span></td>
              <td>${u.isActive ? html`<span class="pill pill-good">${icon('check')}Active</span>` : html`<span class="pill pill-neutral">Disabled</span>`}</td>
              <td>${fmtRelative(u.lastLoginAt)}</td>
              <td>${fmtDate(u.createdAt)}</td>
              <td class="actions-col">
                <button class="btn-icon" data-edit="${u.id}" title="Edit" aria-label="Edit ${u.username}">${icon('edit')}</button>
                ${u.id !== ctx.user.id ? html`<button class="btn-icon danger" data-delete="${u.id}" title="Delete" aria-label="Delete ${u.username}">${icon('trash')}</button>` : ''}
              </td>
            </tr>`)}</tbody>
        </table>
        </div>
      </section>`);

    const byId = new Map(data.map((u) => [String(u.id), u]));
    $('#addBtn', ctx.el).addEventListener('click', () => openUserForm(null, load));
    $$('[data-edit]', ctx.el).forEach((b) => b.addEventListener('click', () => openUserForm(byId.get(b.dataset.edit), load)));
    $$('[data-delete]', ctx.el).forEach((b) => b.addEventListener('click', async () => {
      const u = byId.get(b.dataset.delete);
      if (!(await confirmDialog({ title: 'Delete user?', message: `The account "${u.username}" will be deleted. Their past actions stay in the audit log.` }))) return;
      try {
        await api(`/users/${u.id}`, { method: 'DELETE' });
        toast('User deleted');
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    }));
  }
  await load();
}
