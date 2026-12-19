import { api } from '../api.js';
import {
  html, raw, setHtml, icon, $, $$, toast, openModal, confirmDialog, formValues, fmtCgpa, fmtDate, fmtDateTime,
  fmtPct, statusBadge, standingBadge, can, initials, currentTerm,
} from '../ui.js';
import { columnChart, chartTable, wireChartCard } from '../charts.js';
import { openStudentForm } from './students.js';

const GENDER = { M: 'Male', F: 'Female' };

function age(dob) {
  if (!dob) return null;
  const d = new Date(`${dob}T00:00:00`);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
}

function gradeClass(grade) {
  if (!grade) return 'grade-pending';
  if (grade.letter === 'F') return 'grade-fail';
  if (grade.points >= 3.67) return 'grade-top';
  return '';
}

function termOptions(selectedTerm) {
  const now = new Date();
  const terms = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 6; y--) terms.push(`Fall ${y}`, `Spring ${y}`);
  if (selectedTerm && !terms.includes(selectedTerm)) terms.push(selectedTerm);
  return terms.map((t) => html`<option ${t === selectedTerm ? raw('selected') : ''}>${t}</option>`);
}

function openResultForm(enrollment, onSaved) {
  openModal({
    title: `${enrollment.code} · ${enrollment.title}`,
    submitLabel: 'Save result',
    body: html`
      <div class="form-grid">
        <div class="field span-2"><label>Term<select name="term">${termOptions(enrollment.term)}</select></label></div>
        <div class="field"><label>Marks (0–100)<input name="marks" type="number" min="0" max="100" step="0.5" value="${enrollment.marks ?? ''}" placeholder="In progress"></label>
          <p class="hint">Leave empty while the course is in progress</p></div>
        <div class="field"><label>Attendance %<input name="attendance" type="number" min="0" max="100" step="0.5" value="${enrollment.attendance ?? ''}"></label></div>
      </div>`,
    async onSubmit(form) {
      await api(`/enrollments/${enrollment.id}`, { method: 'PUT', body: formValues(form) });
      toast('Result saved');
      onSaved();
      return true;
    },
  });
}

async function openRegisterForm(student, onSaved) {
  const { data: courses } = await api('/courses');
  const taken = new Set(student.enrollments.map((e) => e.course_id));
  const available = courses.filter((c) => !taken.has(c.id));
  const own = available.filter((c) => c.department_id === student.department_id);
  const other = available.filter((c) => c.department_id !== student.department_id);
  const option = (c) => html`<option value="${c.id}">${c.code} · ${c.title} (Sem ${c.semester}, ${c.credit_hours} cr)</option>`;

  openModal({
    title: 'Register a course',
    submitLabel: 'Register',
    body: html`
      <div class="form-grid">
        <div class="field span-2"><label>Course
          <select name="course_id" required>
            <option value="">Select a course</option>
            <optgroup label="${student.department_name}">${own.map(option)}</optgroup>
            ${other.length ? html`<optgroup label="Other departments (electives)">${other.map(option)}</optgroup>` : ''}
          </select></label></div>
        <div class="field span-2"><label>Term<select name="term">${termOptions(currentTerm())}</select></label></div>
        <div class="field"><label>Marks (optional)<input name="marks" type="number" min="0" max="100" step="0.5" placeholder="In progress"></label></div>
        <div class="field"><label>Attendance % (optional)<input name="attendance" type="number" min="0" max="100" step="0.5"></label></div>
      </div>`,
    async onSubmit(form) {
      await api(`/students/${student.id}/enrollments`, { method: 'POST', body: formValues(form) });
      toast('Course registered');
      onSaved();
      return true;
    },
  });
}

export async function renderStudentDetail(ctx) {
  const canEdit = can(ctx.user, 'admin', 'staff');

  const load = async () => {
    const s = await api(`/students/${encodeURIComponent(ctx.params.id)}`);
    if (!ctx.isActive()) return;
    ctx.setTitle(`${s.first_name} ${s.last_name}`);

    const byTerm = new Map();
    for (const e of s.enrollments) {
      if (!byTerm.has(e.term)) byTerm.set(e.term, []);
      byTerm.get(e.term).push(e);
    }
    const terms = s.terms;
    const graded = terms.filter((t) => t.sgpa !== null);

    setHtml(ctx.el, html`
      <a class="back-link" href="#/students">${icon('arrowLeft')}All students</a>

      <section class="card profile-head">
        <span class="avatar avatar-lg">${initials(s.first_name, s.last_name)}</span>
        <div class="profile-main">
          <h2>${s.first_name} ${s.last_name}</h2>
          <p class="muted"><span class="mono">${s.enrollment_no}</span> · ${s.department_name} · Semester ${s.semester}</p>
          <div class="badges">${statusBadge(s.status)} ${standingBadge(s.standing)}</div>
        </div>
        <div class="page-actions">
          ${canEdit ? html`<button class="btn btn-secondary" id="editBtn">${icon('edit')}Edit</button>` : ''}
          ${can(ctx.user, 'admin') ? html`<button class="btn btn-danger-outline" id="deleteBtn">${icon('trash')}Delete</button>` : ''}
        </div>
      </section>

      <div class="stat-grid stat-grid-4">
        <div class="stat-tile"><div class="stat-head">CGPA</div><div class="stat-value">${fmtCgpa(s.cgpa)}</div><div class="stat-hint">out of 4.00</div></div>
        <div class="stat-tile"><div class="stat-head">Credits completed</div><div class="stat-value">${s.credits_completed}</div><div class="stat-hint">passed credit hours</div></div>
        <div class="stat-tile"><div class="stat-head">Courses</div><div class="stat-value">${s.enrollments.length}</div><div class="stat-hint">${s.enrollments.filter((e) => e.marks === null).length} in progress</div></div>
        <div class="stat-tile"><div class="stat-head">Average attendance</div><div class="stat-value">${fmtPct(s.avg_attendance, 1)}</div><div class="stat-hint">across all courses</div></div>
      </div>

      <div class="split">
        <section class="card">
          <header class="card-head"><div><h2>Personal details</h2></div></header>
          <dl class="details">
            <dt>Email</dt><dd><a href="mailto:${s.email}">${s.email}</a></dd>
            <dt>Phone</dt><dd>${s.phone || '—'}</dd>
            <dt>Gender</dt><dd>${GENDER[s.gender] || '—'}</dd>
            <dt>Date of birth</dt><dd>${s.date_of_birth ? `${fmtDate(s.date_of_birth)} (age ${age(s.date_of_birth)})` : '—'}</dd>
            <dt>City</dt><dd>${s.city || '—'}</dd>
            <dt>Address</dt><dd>${s.address || '—'}</dd>
            <dt>Admitted</dt><dd>${fmtDate(s.admission_date)}</dd>
            <dt>Last updated</dt><dd>${fmtDateTime(s.updated_at)}</dd>
          </dl>
        </section>
        <section class="card chart-card" id="sgpaCard">
          <header class="card-head">
            <div><h2>SGPA by term</h2><p class="muted">Grade point average of each completed term</p></div>
            <button class="btn btn-ghost btn-sm" data-toggle-view aria-pressed="false">Table</button>
          </header>
          <div class="chart-body">${graded.length ? '' : html`<p class="muted">No graded terms yet</p>`}</div>
          <div class="chart-table">${chartTable(terms.map((t) => [t.term, t.sgpa === null ? 'In progress' : fmtCgpa(t.sgpa), t.credits]), ['Term', 'SGPA', 'Graded credits'])}</div>
        </section>
      </div>

      <section class="card">
        <header class="card-head">
          <div><h2>Academic record</h2><p class="muted">Course results grouped by term</p></div>
          ${canEdit ? html`<button class="btn btn-primary btn-sm" id="registerBtn">${icon('plus')}Register course</button>` : ''}
        </header>
        ${s.enrollments.length ? [...byTerm.entries()].map(([term, items]) => {
          const t = terms.find((x) => x.term === term);
          return html`
            <div class="term-block">
              <div class="term-head">
                <h3>${term}</h3>
                <span class="muted">${items.length} course${items.length === 1 ? '' : 's'} · SGPA <strong>${t && t.sgpa !== null ? fmtCgpa(t.sgpa) : 'in progress'}</strong></span>
              </div>
              <div class="table-wrap">
              <table class="table table-compact table-terms">
                <colgroup><col class="c-code"><col><col class="c-num"><col class="c-num"><col class="c-grade"><col class="c-att">${canEdit ? html`<col class="c-act">` : ''}</colgroup>
                <thead><tr><th>Code</th><th>Course</th><th class="num">Credits</th><th class="num">Marks</th><th>Grade</th><th class="num">Attendance</th>${canEdit ? html`<th class="actions-col"><span class="sr-only">Actions</span></th>` : ''}</tr></thead>
                <tbody>${items.map((e) => html`
                  <tr>
                    <td class="mono">${e.code}</td>
                    <td>${e.title}</td>
                    <td class="num">${e.credit_hours}</td>
                    <td class="num">${e.marks ?? '—'}</td>
                    <td><span class="grade ${gradeClass(e.grade)}">${e.grade ? e.grade.letter : 'In progress'}</span></td>
                    <td class="num ${e.attendance !== null && e.attendance < 75 ? 'text-critical' : ''}">${fmtPct(e.attendance)}</td>
                    ${canEdit ? html`<td class="actions-col">
                      <button class="btn-icon" data-result="${e.id}" title="Edit result" aria-label="Edit result for ${e.code}">${icon('edit')}</button>
                      <button class="btn-icon danger" data-drop="${e.id}" title="Remove registration" aria-label="Remove ${e.code}">${icon('trash')}</button>
                    </td>` : ''}
                  </tr>`)}</tbody>
              </table>
              </div>
            </div>`;
        }) : html`<p class="muted">No courses registered yet</p>`}
      </section>`);

    if (graded.length) {
      columnChart($('#sgpaCard .chart-body', ctx.el), {
        // Accent on the latest graded term; earlier terms are context
        data: graded.map((t, i) => ({ label: t.term, short: t.term.replace('Spring ', 'Sp ').replace('Fall ', 'Fa '), value: t.sgpa, tip: `${t.term}: SGPA ${fmtCgpa(t.sgpa)} (${t.credits} credits)`, highlight: i === graded.length - 1 })),
        max: 4,
        format: fmtCgpa,
        height: 220,
        label: 'SGPA by term',
      });
    }
    wireChartCard($('#sgpaCard', ctx.el));

    const byId = new Map(s.enrollments.map((e) => [String(e.id), e]));
    if (canEdit) {
      $('#editBtn', ctx.el).addEventListener('click', async () => {
        if (await openStudentForm(s)) load();
      });
      $('#registerBtn', ctx.el).addEventListener('click', () => openRegisterForm(s, load).catch((err) => toast(err.message, 'error')));
      $$('[data-result]', ctx.el).forEach((b) => b.addEventListener('click', () => openResultForm(byId.get(b.dataset.result), load)));
      $$('[data-drop]', ctx.el).forEach((b) => b.addEventListener('click', async () => {
        const e = byId.get(b.dataset.drop);
        if (!(await confirmDialog({ title: 'Remove course registration?', message: `${e.code} ${e.title} (${e.term}) and its result will be removed from this student's record.`, confirmLabel: 'Remove' }))) return;
        try {
          await api(`/enrollments/${e.id}`, { method: 'DELETE' });
          toast('Registration removed');
          load();
        } catch (err) {
          toast(err.message, 'error');
        }
      }));
    }
    const del = $('#deleteBtn', ctx.el);
    if (del) {
      del.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: 'Delete student?', message: `${s.first_name} ${s.last_name} (${s.enrollment_no}) and all of their course results will be permanently deleted.` }))) return;
        try {
          await api(`/students/${s.id}`, { method: 'DELETE' });
          toast('Student deleted');
          ctx.navigate('/students');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }
  };
  await load();
}
