import { api } from '../api.js';
import {
  html, setHtml, icon, $, $$, fmtNumber, fmtCgpa, fmtPct, fmtRelative, STATUS_LABELS, can,
} from '../ui.js';
import { columnChart, rankList, stackedBar, chartTable, wireChartCard } from '../charts.js';
import { describeAudit, auditActor } from './audit.js';

function statTile({ label, value, hint, tone = '' }) {
  return html`
    <div class="stat-tile ${tone}">
      <div class="stat-head">${label}</div>
      <div class="stat-value">${value}</div>
      ${hint ? html`<div class="stat-hint">${hint}</div>` : ''}
    </div>`;
}

function chartCard(id, title, subtitle, tableHtml, extraClass = '') {
  return html`
    <section class="card chart-card ${extraClass}" id="${id}">
      <header class="card-head">
        <div><h2>${title}</h2><p class="muted">${subtitle}</p></div>
        <button class="btn btn-ghost btn-sm" data-toggle-view aria-pressed="false">Table</button>
      </header>
      <div class="chart-body"></div>
      <div class="chart-table">${tableHtml}</div>
    </section>`;
}

export async function renderDashboard(ctx) {
  const load = async () => {
    const d = await api('/dashboard');
    if (!ctx.isActive()) return;
    const t = d.totals;
    const deptByActive = d.byDepartment;
    const gradedTotal = d.gradeDistribution.reduce((n, x) => n + x.count, 0);
    const deptByCgpa = [...d.byDepartment].filter((x) => x.avg_cgpa !== null).sort((a, b) => b.avg_cgpa - a.avg_cgpa);

    setHtml(ctx.el, html`
      <div class="page-head">
        <div>
          <h2 class="page-heading">Academic overview</h2>
          <p class="muted" title="Figures refresh every 60 seconds">All departments · updated ${fmtRelative(d.generatedAt)}</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" id="refreshBtn">${icon('refresh')}Refresh</button>
          ${can(ctx.user, 'admin', 'staff') ? html`<a class="btn btn-primary" href="#/students?new=1">${icon('plus')}Add student</a>` : ''}
        </div>
      </div>

      <div class="stat-grid">
        ${statTile({ label: 'Total students', value: fmtNumber(t.students), hint: `${fmtNumber(t.graduated)} graduated` })}
        ${statTile({ label: 'Active students', value: fmtNumber(t.active), hint: `${fmtPct((t.active / Math.max(1, t.students)) * 100)} of all records` })}
        ${statTile({ label: 'Average CGPA', value: fmtCgpa(t.avg_cgpa), hint: 'Active students · 4.00 scale' })}
        ${statTile({ label: 'On probation', value: fmtNumber(t.at_risk), hint: html`<a href="#/students?standing=probation&status=active">CGPA below 2.00 →</a>`, tone: t.at_risk ? 'tone-critical' : '' })}
        ${statTile({ label: 'Courses offered', value: fmtNumber(t.courses), hint: `${fmtNumber(t.departments)} departments` })}
        ${statTile({ label: 'Current registrations', value: fmtNumber(t.in_progress), hint: `Attendance ${fmtPct(t.current_attendance, 1)}` })}
      </div>

      <div class="dash-lead">
        ${chartCard('chGrades', 'Grade distribution', `${fmtNumber(gradedTotal)} graded course results · most common grade highlighted`,
          chartTable(d.gradeDistribution.map((x) => [x.grade, fmtNumber(x.count)]), ['Grade', 'Results']), 'chart-lead')}
        <div class="dash-side">
          ${chartCard('chStatus', 'Enrollment status', `${fmtNumber(t.students)} student records`,
            chartTable(d.byStatus.map((x) => [STATUS_LABELS[x.status], fmtNumber(x.count)]), ['Status', 'Students']))}
          ${chartCard('chAdmissions', 'Admissions by year', `Latest intake highlighted`,
            chartTable(d.admissionsByYear.map((x) => [x.year, fmtNumber(x.count)]), ['Year', 'Students']))}
        </div>
      </div>

      <div class="dash-row">
        ${chartCard('chDept', 'Active students by department', 'Headcount, largest first',
          chartTable(deptByActive.map((x) => [x.name, fmtNumber(x.active)]), ['Department', 'Active students']))}
        ${chartCard('chCgpa', 'Average CGPA by department', 'Active students, highest first',
          chartTable(deptByCgpa.map((x) => [x.name, fmtCgpa(x.avg_cgpa)]), ['Department', 'Average CGPA']))}
        ${chartCard('chSem', 'Active students by semester', 'Semesters 1–8',
          chartTable(d.bySemester.map((x) => [`Semester ${x.semester}`, fmtNumber(x.count)]), ['Semester', 'Students']))}
      </div>

      <div class="split">
        <section class="card">
          <header class="card-head"><div><h2>Top performers</h2><p class="muted">Highest CGPA among active students (12+ credits)</p></div></header>
          <table class="table">
            <thead><tr><th>Student</th><th>Dept.</th><th class="num">Sem.</th><th class="num">CGPA</th></tr></thead>
            <tbody>${d.topStudents.map((s) => html`
              <tr class="row-link" data-href="#/students/${s.id}">
                <td><a href="#/students/${s.id}">${s.name}</a><div class="sub">${s.enrollment_no}</div></td>
                <td>${s.department_code}</td><td class="num">${s.semester}</td><td class="num"><strong>${fmtCgpa(s.cgpa)}</strong></td>
              </tr>`)}</tbody>
          </table>
        </section>
        ${ctx.user.role !== 'viewer' ? html`
          <section class="card">
            <header class="card-head">
              <div><h2>Recent activity</h2><p class="muted">Latest changes recorded in the audit trail</p></div>
              ${can(ctx.user, 'admin') ? html`<a class="btn btn-ghost btn-sm" href="#/audit">View all</a>` : ''}
            </header>
            <ul class="activity">${d.recentActivity.map((a) => html`
              <li>
                <span class="activity-icon">${icon(a.action === 'delete' ? 'trash' : a.action === 'create' ? 'plus' : a.action.startsWith('login') ? 'key' : 'edit')}</span>
                <div><p>${describeAudit(a)}</p><span class="muted">${auditActor(a)} · ${fmtRelative(a.created_at)}</span></div>
              </li>`)}</ul>
          </section>` : ''}
      </div>`);

    // One accent per chart: the peak (or the latest intake); everything else is neutral
    const peak = (rows, key) => Math.max(...rows.map((r) => r[key] ?? 0));
    const semPeak = peak(d.bySemester, 'count');
    const deptPeak = peak(deptByActive, 'active');
    const cgpaPeak = peak(deptByCgpa, 'avg_cgpa');
    const gradePeak = peak(d.gradeDistribution, 'count');
    const latestYear = peak(d.admissionsByYear, 'year');
    // Lead chart: the grade distribution, large; everything else is smaller and different in kind
    columnChart($('#chGrades .chart-body', ctx.el), {
      data: d.gradeDistribution.map((x) => ({ label: `Grade ${x.grade}`, short: x.grade, value: x.count, highlight: x.count === gradePeak })),
      height: 380,
      label: 'Grade distribution',
    });
    columnChart($('#chAdmissions .chart-body', ctx.el), {
      data: d.admissionsByYear.map((x) => ({ label: `Admitted in ${x.year}`, short: String(x.year), value: x.count, highlight: x.year === latestYear })),
      height: 168,
      label: 'Admissions by year',
    });
    rankList($('#chDept .chart-body', ctx.el), {
      data: [...deptByActive].sort((a, b) => b.active - a.active).map((x) => ({ label: x.name, value: x.active, highlight: x.active === deptPeak })),
      label: 'Active students by department',
    });
    rankList($('#chCgpa .chart-body', ctx.el), {
      data: deptByCgpa.map((x) => ({ label: x.name, value: x.avg_cgpa, highlight: x.avg_cgpa === cgpaPeak })),
      max: 4,
      format: fmtCgpa,
      label: 'Average CGPA by department',
    });
    columnChart($('#chSem .chart-body', ctx.el), {
      data: d.bySemester.map((x) => ({ label: `Semester ${x.semester}`, short: String(x.semester), value: x.count, highlight: x.count === semPeak })),
      height: 196,
      label: 'Active students by semester',
    });
    stackedBar($('#chStatus .chart-body', ctx.el), {
      data: d.byStatus.map((x) => ({ label: STATUS_LABELS[x.status], value: x.count })),
      label: 'Enrollment status',
    });

    $$('.chart-card', ctx.el).forEach(wireChartCard);
    $$('.row-link', ctx.el).forEach((row) => row.addEventListener('click', (e) => {
      if (!e.target.closest('a')) location.hash = row.dataset.href;
    }));
    $('#refreshBtn', ctx.el).addEventListener('click', load);
  };
  await load();
}
