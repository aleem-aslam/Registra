import { api, qs } from '../api.js';
import {
  html, raw, setHtml, icon, $, $$, toast, openModal, confirmDialog, formValues, fmtNumber, fmtCgpa,
  statusBadge, emptyState, pager, debounce, can, initials, STATUS_LABELS, skeleton,
} from '../ui.js';

let departmentsCache = null;
export async function getDepartments(force = false) {
  if (!departmentsCache || force) departmentsCache = (await api('/departments')).data;
  return departmentsCache;
}

const field = (label, control, { span = 1, hint } = {}) => html`
  <div class="field ${span === 2 ? 'span-2' : ''}">
    <label>${label}${control}</label>
    ${hint ? html`<p class="hint">${hint}</p>` : ''}
  </div>`;

const selected = (a, b) => (String(a) === String(b) ? raw('selected') : '');

/** Opens the add/edit student dialog. Resolves with the saved student or null. */
export async function openStudentForm(student = null) {
  const depts = await getDepartments();
  const s = student || { status: 'active', semester: 1, admission_date: new Date().toISOString().slice(0, 10) };
  return new Promise((resolve) => {
    let saved = null;
    const { dialog } = openModal({
      title: student ? `Edit ${student.first_name} ${student.last_name}` : 'Add student',
      size: 'lg',
      submitLabel: student ? 'Save changes' : 'Add student',
      body: html`
        <div class="form-grid">
          ${field('First name', html`<input name="first_name" value="${s.first_name || ''}" required maxlength="50">`)}
          ${field('Last name', html`<input name="last_name" value="${s.last_name || ''}" required maxlength="50">`)}
          ${field('Enrollment number', html`<input name="enrollment_no" value="${s.enrollment_no || ''}" required placeholder="01-134229-001" inputmode="numeric">`, { hint: 'Format: campus-program+intake-serial' })}
          ${field('Email', html`<input name="email" type="email" value="${s.email || ''}" required maxlength="120">`)}
          ${field('Department', html`<select name="department_id" required>
              <option value="">Select department</option>
              ${depts.map((d) => html`<option value="${d.id}" ${selected(d.id, s.department_id)}>${d.name} (${d.code})</option>`)}
            </select>`)}
          ${field('Semester', html`<select name="semester" required>
              ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => html`<option value="${n}" ${selected(n, s.semester)}>Semester ${n}</option>`)}
            </select>`)}
          ${field('Status', html`<select name="status">
              ${Object.entries(STATUS_LABELS).map(([v, l]) => html`<option value="${v}" ${selected(v, s.status)}>${l}</option>`)}
            </select>`)}
          ${field('Admission date', html`<input name="admission_date" type="date" value="${s.admission_date || ''}" required>`)}
          ${field('Gender', html`<select name="gender">
              <option value="">Not specified</option>
              <option value="M" ${selected('M', s.gender)}>Male</option>
              <option value="F" ${selected('F', s.gender)}>Female</option>
            </select>`)}
          ${field('Date of birth', html`<input name="date_of_birth" type="date" value="${s.date_of_birth || ''}">`)}
          ${field('Phone', html`<input name="phone" type="tel" value="${s.phone || ''}" placeholder="+92-300-1234567" maxlength="20">`)}
          ${field('City', html`<input name="city" value="${s.city || ''}" maxlength="50">`)}
          ${field('Address', html`<input name="address" value="${s.address || ''}" maxlength="255">`, { span: 2 })}
        </div>`,
      async onSubmit(form) {
        const body = formValues(form);
        saved = student
          ? await api(`/students/${student.id}`, { method: 'PUT', body })
          : await api('/students', { method: 'POST', body });
        toast(student ? 'Student updated' : `${saved.first_name} ${saved.last_name} added`);
        return true;
      },
    });
    dialog.addEventListener('close', () => resolve(saved));
  });
}

const CSV_TEMPLATE = 'enrollment_no,first_name,last_name,email,phone,gender,date_of_birth,department_code,semester,status,admission_date,city,address\r\n'
  + '01-135226-901,Sample,Student,sample.student@student.sis.edu.pk,+92-300-1234567,F,2007-05-14,IT,1,active,2026-09-01,Islamabad,House 1 Street 2 F-7\r\n';

function downloadText(filename, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openImportDialog(onDone) {
  openModal({
    title: 'Import students from CSV',
    submitLabel: 'Import',
    body: html`
      <p class="muted">Rows are matched by enrollment number: existing students are updated, new ones are added.
        If any row has an error, nothing is imported.</p>
      <div class="field">
        <label>CSV file<input type="file" name="file" accept=".csv,text/csv" required></label>
        <p class="hint">Required columns: enrollment_no, first_name, last_name, email, department_code, semester, admission_date.
          <button type="button" class="link" id="tplBtn">Download a template</button></p>
      </div>
      <div id="importResult"></div>`,
    async onSubmit(form) {
      const file = form.elements.file.files[0];
      const result = $('#importResult', form);
      if (!file) {
        setHtml(result, html`<p class="field-error">Choose a CSV file first</p>`);
        return false;
      }
      const text = await file.text();
      try {
        const r = await api('/students/import', { method: 'POST', body: text, headers: { 'Content-Type': 'text/csv' } });
        toast(`Import complete: ${r.inserted} added, ${r.updated} updated`);
        onDone();
        return true;
      } catch (err) {
        if (err.body && err.body.rows) {
          setHtml(result, html`
            <div class="import-errors">
              <p><strong>${err.message}</strong></p>
              <ul>${err.body.rows.map((r) => html`<li>Line ${r.line}: ${Object.values(r.errors || {}).join('; ')}</li>`)}</ul>
            </div>`);
          return false;
        }
        throw err;
      }
    },
  });
  $('#tplBtn').addEventListener('click', () => downloadText('students-template.csv', CSV_TEMPLATE));
}

export async function renderStudents(ctx) {
  const depts = await getDepartments(true);
  const canEdit = can(ctx.user, 'admin', 'staff');
  const isAdmin = can(ctx.user, 'admin');
  const f = {
    q: ctx.query.q || '',
    department: ctx.query.department || '',
    semester: ctx.query.semester || '',
    status: ctx.query.status || '',
    standing: ctx.query.standing || '',
    sort: ctx.query.sort || 'name',
    order: ctx.query.order || 'asc',
    page: Number(ctx.query.page) || 1,
    pageSize: Number(ctx.query.pageSize) || 20,
  };

  setHtml(ctx.el, html`
    <div class="page-head">
      <div>
        <h2 class="page-heading">Student records</h2>
        <p class="muted" id="countLine">Loading…</p>
      </div>
      <div class="page-actions">
        ${canEdit ? html`<button class="btn btn-secondary" id="importBtn">${icon('upload')}Import CSV</button>` : ''}
        <a class="btn btn-secondary" id="exportBtn" href="#" download>${icon('download')}Export CSV</a>
        ${canEdit ? html`<button class="btn btn-primary" id="addBtn">${icon('plus')}Add student</button>` : ''}
      </div>
    </div>

    <section class="card">
      <form class="filters" id="filters" role="search">
        <div class="search-input">${icon('search')}<input type="search" name="q" value="${f.q}" placeholder="Name, enrollment no. or email" aria-label="Search"></div>
        <select name="department" aria-label="Department">
          <option value="">All departments</option>
          ${depts.map((d) => html`<option value="${d.id}" ${selected(d.id, f.department)}>${d.name}</option>`)}
        </select>
        <select name="semester" aria-label="Semester">
          <option value="">All semesters</option>
          ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => html`<option value="${n}" ${selected(n, f.semester)}>Semester ${n}</option>`)}
        </select>
        <select name="status" aria-label="Status">
          <option value="">All statuses</option>
          ${Object.entries(STATUS_LABELS).map(([v, l]) => html`<option value="${v}" ${selected(v, f.status)}>${l}</option>`)}
        </select>
        <select name="standing" aria-label="Academic standing">
          <option value="">Any standing</option>
          <option value="excellent" ${selected('excellent', f.standing)}>Excellent (CGPA 3.50+)</option>
          <option value="probation" ${selected('probation', f.standing)}>Probation (CGPA below 2.00)</option>
        </select>
        <button type="button" class="btn btn-ghost" id="resetFilters">Reset</button>
      </form>
      <div class="table-wrap" id="tableWrap">${skeleton(8)}</div>
      <div id="pagerWrap"></div>
    </section>`);

  const form = $('#filters', ctx.el);
  const columns = [
    ['name', 'Student'], ['enrollment_no', 'Enrollment no.'], ['department', 'Department'],
    ['semester', 'Semester', 'num'], ['cgpa', 'CGPA', 'num'], ['status', 'Status'],
  ];

  async function load() {
    ctx.replaceQuery({
      q: f.q, department: f.department, semester: f.semester, status: f.status, standing: f.standing,
      sort: f.sort === 'name' ? '' : f.sort, order: f.order === 'asc' ? '' : f.order,
      page: f.page > 1 ? f.page : '', pageSize: f.pageSize !== 20 ? f.pageSize : '',
    });
    const filterQs = { q: f.q, department: f.department, semester: f.semester, status: f.status, standing: f.standing, sort: f.sort, order: f.order };
    $('#exportBtn', ctx.el).href = `/api/students/export${qs(filterQs)}`;

    const res = await api(`/students${qs({ ...filterQs, page: f.page, pageSize: f.pageSize })}`);
    if (!ctx.isActive()) return;
    $('#countLine', ctx.el).textContent = `${fmtNumber(res.total)} student${res.total === 1 ? '' : 's'} match the current filters`;

    if (!res.data.length) {
      setHtml($('#tableWrap', ctx.el), emptyState('No students found', 'Try a different search or clear the filters.'));
      setHtml($('#pagerWrap', ctx.el), '');
      return;
    }

    setHtml($('#tableWrap', ctx.el), html`
      <table class="table table-hover">
        <thead><tr>
          ${columns.map(([key, label, cls]) => html`
            <th class="${cls || ''}" aria-sort="${f.sort === key ? (f.order === 'asc' ? 'ascending' : 'descending') : 'none'}">
              <button class="sort ${f.sort === key ? `sorted ${f.order}` : ''}" data-sort="${key}">${label}</button>
            </th>`)}
          <th class="actions-col"><span class="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>
          ${res.data.map((s) => html`
            <tr class="row-link" data-id="${s.id}">
              <td>
                <div class="person">
                  <span class="avatar">${initials(s.first_name, s.last_name)}</span>
                  <div><a href="#/students/${s.id}" class="person-name">${s.first_name} ${s.last_name}</a><div class="sub">${s.email}</div></div>
                </div>
              </td>
              <td class="mono">${s.enrollment_no}</td>
              <td><span title="${s.department_name}">${s.department_code}</span></td>
              <td class="num">${s.semester}</td>
              <td class="num"><span class="${s.cgpa !== null && s.cgpa < 2 ? 'text-critical' : ''}">${fmtCgpa(s.cgpa)}</span></td>
              <td>${statusBadge(s.status)}</td>
              <td class="actions-col">
                ${canEdit ? html`<button class="btn-icon" data-edit="${s.id}" aria-label="Edit ${s.first_name} ${s.last_name}" title="Edit">${icon('edit')}</button>` : ''}
                ${isAdmin ? html`<button class="btn-icon danger" data-delete="${s.id}" aria-label="Delete ${s.first_name} ${s.last_name}" title="Delete">${icon('trash')}</button>` : ''}
              </td>
            </tr>`)}
        </tbody>
      </table>`);
    setHtml($('#pagerWrap', ctx.el), html`
      <div class="pager-row">
        ${pager({ page: res.page, pageSize: res.pageSize, total: res.total })}
        <label class="page-size">Rows
          <select id="pageSize">${[10, 20, 50, 100].map((n) => html`<option ${selected(n, f.pageSize)}>${n}</option>`)}</select>
        </label>
      </div>`);

    const rows = new Map(res.data.map((s) => [String(s.id), s]));
    $$('[data-sort]', ctx.el).forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.sort;
      f.order = f.sort === key && f.order === 'asc' ? 'desc' : 'asc';
      f.sort = key;
      f.page = 1;
      load();
    }));
    $$('.row-link', ctx.el).forEach((tr) => tr.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return;
      ctx.navigate(`/students/${tr.dataset.id}`);
    }));
    $$('[data-edit]', ctx.el).forEach((b) => b.addEventListener('click', async () => {
      if (await openStudentForm(rows.get(b.dataset.edit))) load();
    }));
    $$('[data-delete]', ctx.el).forEach((b) => b.addEventListener('click', async () => {
      const s = rows.get(b.dataset.delete);
      const ok = await confirmDialog({
        title: 'Delete student?',
        message: `${s.first_name} ${s.last_name} (${s.enrollment_no}) and all of their course results will be permanently deleted.`,
      });
      if (!ok) return;
      try {
        await api(`/students/${s.id}`, { method: 'DELETE' });
        toast('Student deleted');
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    }));
    $$('[data-page]', ctx.el).forEach((b) => b.addEventListener('click', () => {
      f.page = Number(b.dataset.page);
      load();
    }));
    $('#pageSize', ctx.el).addEventListener('change', (e) => {
      f.pageSize = Number(e.target.value);
      f.page = 1;
      load();
    });
  }

  const onFilter = () => {
    const v = formValues(form);
    Object.assign(f, { q: v.q.trim(), department: v.department, semester: v.semester, status: v.status, standing: v.standing, page: 1 });
    load().catch((err) => toast(err.message, 'error'));
  };
  form.addEventListener('submit', (e) => e.preventDefault());
  form.elements.q.addEventListener('input', debounce(onFilter, 300));
  $$('select', form).forEach((s) => s.addEventListener('change', onFilter));
  $('#resetFilters', ctx.el).addEventListener('click', () => {
    form.reset();
    $$('select', form).forEach((s) => { s.value = ''; });
    form.elements.q.value = '';
    onFilter();
  });

  if (canEdit) {
    $('#addBtn', ctx.el).addEventListener('click', async () => {
      const saved = await openStudentForm();
      if (saved) ctx.navigate(`/students/${saved.id}`);
    });
    $('#importBtn', ctx.el).addEventListener('click', () => openImportDialog(() => load()));
  }

  await load();
  if (ctx.query.new && canEdit) {
    const saved = await openStudentForm();
    if (saved && ctx.isActive()) ctx.navigate(`/students/${saved.id}`);
  }
}
