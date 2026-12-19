import { api } from '../api.js';
import {
  html, setHtml, icon, $, $$, toast, openModal, confirmDialog, formValues, fmtNumber, fmtCgpa, can,
} from '../ui.js';
import { getDepartments } from './students.js';

function openDepartmentForm(dept, onSaved) {
  const d = dept || {};
  openModal({
    title: dept ? `Edit ${dept.name}` : 'Add department',
    submitLabel: dept ? 'Save changes' : 'Add department',
    body: html`
      <div class="form-grid">
        <div class="field span-2"><label>Name<input name="name" value="${d.name || ''}" required maxlength="100"></label></div>
        <div class="field"><label>Code<input name="code" value="${d.code || ''}" required maxlength="10" placeholder="CS"></label></div>
        <div class="field"><label>Program code<input name="program_code" value="${d.program_code || ''}" required pattern="\\d{4}" maxlength="4" placeholder="1342" inputmode="numeric"></label>
          <p class="hint">Used in enrollment numbers (01-<strong>1342</strong>26-001).</p></div>
        <div class="field span-2"><label>Head of department<input name="head_of_department" value="${d.head_of_department || ''}" maxlength="100"></label></div>
      </div>`,
    async onSubmit(form) {
      const body = formValues(form);
      if (dept) await api(`/departments/${dept.id}`, { method: 'PUT', body });
      else await api('/departments', { method: 'POST', body });
      toast(dept ? 'Department updated' : 'Department added');
      onSaved();
      return true;
    },
  });
}

export async function renderDepartments(ctx) {
  const isAdmin = can(ctx.user, 'admin');

  async function load() {
    const depts = await getDepartments(true);
    if (!ctx.isActive()) return;
    setHtml(ctx.el, html`
      <div class="page-head">
        <div><h2 class="page-heading">Departments</h2><p class="muted">${depts.length} academic departments</p></div>
        <div class="page-actions">${isAdmin ? html`<button class="btn btn-primary" id="addBtn">${icon('plus')}Add department</button>` : ''}</div>
      </div>
      <div class="dept-grid">
        ${depts.map((d) => html`
          <section class="card dept-card">
            <header class="dept-head">
              <span class="dept-code">${d.code}</span>
              <div><h2>${d.name}</h2><p class="muted">${d.head_of_department || 'Head not assigned'}</p></div>
            </header>
            <dl class="dept-stats">
              <div><dt>Active students</dt><dd>${fmtNumber(d.active_count)}</dd></div>
              <div><dt>All records</dt><dd>${fmtNumber(d.student_count)}</dd></div>
              <div><dt>Courses</dt><dd>${fmtNumber(d.course_count)}</dd></div>
              <div><dt>Avg. CGPA</dt><dd>${fmtCgpa(d.avg_cgpa)}</dd></div>
            </dl>
            <footer class="dept-foot">
              <span class="muted">Program code <span class="mono">${d.program_code}</span></span>
              <div>
                <a class="btn btn-ghost btn-sm" href="#/students?department=${d.id}">Students</a>
                <a class="btn btn-ghost btn-sm" href="#/courses?department=${d.id}">Courses</a>
                ${isAdmin ? html`
                  <button class="btn-icon" data-edit="${d.id}" title="Edit" aria-label="Edit ${d.name}">${icon('edit')}</button>
                  <button class="btn-icon danger" data-delete="${d.id}" title="Delete" aria-label="Delete ${d.name}">${icon('trash')}</button>` : ''}
              </div>
            </footer>
          </section>`)}
      </div>`);

    if (!isAdmin) return;
    const byId = new Map(depts.map((d) => [String(d.id), d]));
    $('#addBtn', ctx.el).addEventListener('click', () => openDepartmentForm(null, load));
    $$('[data-edit]', ctx.el).forEach((b) => b.addEventListener('click', () => openDepartmentForm(byId.get(b.dataset.edit), load)));
    $$('[data-delete]', ctx.el).forEach((b) => b.addEventListener('click', async () => {
      const d = byId.get(b.dataset.delete);
      if (!(await confirmDialog({ title: 'Delete department?', message: `${d.name} will be deleted. This only works when it has no students or courses.` }))) return;
      try {
        await api(`/departments/${d.id}`, { method: 'DELETE' });
        toast('Department deleted');
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    }));
  }
  await load();
}
