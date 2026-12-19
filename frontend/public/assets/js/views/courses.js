import { api, qs } from '../api.js';
import {
  html, raw, setHtml, icon, $, $$, toast, openModal, confirmDialog, formValues, fmtNumber, fmtPct,
  emptyState, debounce, can,
} from '../ui.js';
import { getDepartments } from './students.js';

const sel = (a, b) => (String(a) === String(b) ? raw('selected') : '');

function openCourseForm(course, depts, onSaved) {
  const c = course || { credit_hours: 3, semester: 1 };
  openModal({
    title: course ? `Edit ${course.code}` : 'Add course',
    submitLabel: course ? 'Save changes' : 'Add course',
    body: html`
      <div class="form-grid">
        <div class="field"><label>Course code<input name="code" value="${c.code || ''}" required placeholder="CSC-310" maxlength="12"></label></div>
        <div class="field"><label>Credit hours<select name="credit_hours">${[1, 2, 3, 4].map((n) => html`<option ${sel(n, c.credit_hours)}>${n}</option>`)}</select></label></div>
        <div class="field span-2"><label>Title<input name="title" value="${c.title || ''}" required maxlength="120"></label></div>
        <div class="field"><label>Department<select name="department_id" required>
          <option value="">Select department</option>
          ${depts.map((d) => html`<option value="${d.id}" ${sel(d.id, c.department_id)}>${d.name}</option>`)}
        </select></label></div>
        <div class="field"><label>Semester<select name="semester">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => html`<option value="${n}" ${sel(n, c.semester)}>Semester ${n}</option>`)}</select></label></div>
      </div>`,
    async onSubmit(form) {
      const body = formValues(form);
      if (course) await api(`/courses/${course.id}`, { method: 'PUT', body });
      else await api('/courses', { method: 'POST', body });
      toast(course ? 'Course updated' : 'Course added');
      onSaved();
      return true;
    },
  });
}

export async function renderCourses(ctx) {
  const depts = await getDepartments(true);
  const isAdmin = can(ctx.user, 'admin');
  const f = { department: ctx.query.department || '', semester: ctx.query.semester || '', q: ctx.query.q || '' };

  setHtml(ctx.el, html`
    <div class="page-head">
      <div><h2 class="page-heading">Course catalog</h2><p class="muted" id="countLine">Loading…</p></div>
      <div class="page-actions">${isAdmin ? html`<button class="btn btn-primary" id="addBtn">${icon('plus')}Add course</button>` : ''}</div>
    </div>
    <section class="card">
      <form class="filters" id="filters" role="search">
        <div class="search-input">${icon('search')}<input type="search" name="q" value="${f.q}" placeholder="Course code or title" aria-label="Search courses"></div>
        <select name="department" aria-label="Department"><option value="">All departments</option>
          ${depts.map((d) => html`<option value="${d.id}" ${sel(d.id, f.department)}>${d.name}</option>`)}</select>
        <select name="semester" aria-label="Semester"><option value="">All semesters</option>
          ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => html`<option value="${n}" ${sel(n, f.semester)}>Semester ${n}</option>`)}</select>
      </form>
      <div class="table-wrap" id="tableWrap"></div>
    </section>`);

  const form = $('#filters', ctx.el);

  async function load() {
    ctx.replaceQuery(f);
    const { data } = await api(`/courses${qs(f)}`);
    if (!ctx.isActive()) return;
    $('#countLine', ctx.el).textContent = `${fmtNumber(data.length)} course${data.length === 1 ? '' : 's'} · ${fmtNumber(data.reduce((s, c) => s + c.in_progress, 0))} current registrations`;
    if (!data.length) {
      setHtml($('#tableWrap', ctx.el), emptyState('No courses found', 'Try another department, semester or search term.'));
      return;
    }
    setHtml($('#tableWrap', ctx.el), html`
      <table class="table table-hover">
        <thead><tr>
          <th>Code</th><th>Title</th><th>Department</th><th class="num">Sem.</th><th class="num">Credits</th>
          <th class="num">Enrolled</th><th class="num">In progress</th><th class="num">Avg. marks</th><th class="num">Pass rate</th>
          ${isAdmin ? html`<th class="actions-col"><span class="sr-only">Actions</span></th>` : ''}
        </tr></thead>
        <tbody>${data.map((c) => html`
          <tr>
            <td class="mono">${c.code}</td>
            <td>${c.title}</td>
            <td><span title="${c.department_name}">${c.department_code}</span></td>
            <td class="num">${c.semester}</td>
            <td class="num">${c.credit_hours}</td>
            <td class="num">${fmtNumber(c.enrolled)}</td>
            <td class="num">${fmtNumber(c.in_progress)}</td>
            <td class="num">${c.avg_marks ?? '—'}</td>
            <td class="num ${c.pass_rate !== null && c.pass_rate < 80 ? 'text-critical' : ''}">${fmtPct(c.pass_rate, 1)}</td>
            ${isAdmin ? html`<td class="actions-col">
              <button class="btn-icon" data-edit="${c.id}" title="Edit" aria-label="Edit ${c.code}">${icon('edit')}</button>
              <button class="btn-icon danger" data-delete="${c.id}" title="Delete" aria-label="Delete ${c.code}">${icon('trash')}</button>
            </td>` : ''}
          </tr>`)}</tbody>
      </table>`);

    const byId = new Map(data.map((c) => [String(c.id), c]));
    $$('[data-edit]', ctx.el).forEach((b) => b.addEventListener('click', () => openCourseForm(byId.get(b.dataset.edit), depts, load)));
    $$('[data-delete]', ctx.el).forEach((b) => b.addEventListener('click', async () => {
      const c = byId.get(b.dataset.delete);
      if (!(await confirmDialog({ title: 'Delete course?', message: `${c.code} ${c.title} will be removed from the catalog.` }))) return;
      try {
        await api(`/courses/${c.id}`, { method: 'DELETE' });
        toast('Course deleted');
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    }));
  }

  const onFilter = () => {
    const v = formValues(form);
    Object.assign(f, { q: v.q.trim(), department: v.department, semester: v.semester });
    load().catch((err) => toast(err.message, 'error'));
  };
  form.addEventListener('submit', (e) => e.preventDefault());
  form.elements.q.addEventListener('input', debounce(onFilter, 300));
  $$('select', form).forEach((s) => s.addEventListener('change', onFilter));
  if (isAdmin) $('#addBtn', ctx.el).addEventListener('click', () => openCourseForm(null, depts, load));
  await load();
}
