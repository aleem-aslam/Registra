import { Router } from 'express';
import { query } from '../db.js';
import { cached, CACHE_KEYS } from '../cache.js';
import { GRADE_ORDER } from '../grades.js';

export const dashboardRouter = Router();

async function buildStats() {
  const [totals, byDept, bySemester, byStatus, grades, admissions, top] = await Promise.all([
    query(`SELECT
      (SELECT COUNT(*) FROM students)::int AS students,
      (SELECT COUNT(*) FROM students WHERE status = 'active')::int AS active,
      (SELECT COUNT(*) FROM students WHERE status = 'graduated')::int AS graduated,
      (SELECT COUNT(*) FROM departments)::int AS departments,
      (SELECT COUNT(*) FROM courses)::int AS courses,
      (SELECT COUNT(*) FROM enrollments WHERE marks IS NULL)::int AS in_progress,
      (SELECT ROUND(AVG(r.cgpa), 2) FROM student_results r JOIN students s ON s.id = r.student_id
        WHERE s.status = 'active') AS avg_cgpa,
      (SELECT COUNT(*) FROM student_results r JOIN students s ON s.id = r.student_id
        WHERE s.status = 'active' AND r.cgpa < 2)::int AS at_risk,
      (SELECT ROUND(AVG(attendance), 1) FROM enrollments WHERE marks IS NULL) AS current_attendance`),
    query(`SELECT d.id, d.code, d.name,
        COUNT(s.id) FILTER (WHERE s.status = 'active')::int AS active,
        ROUND(AVG(r.cgpa) FILTER (WHERE s.status = 'active'), 2) AS avg_cgpa
      FROM departments d
      LEFT JOIN students s ON s.department_id = d.id
      LEFT JOIN student_results r ON r.student_id = s.id
      GROUP BY d.id ORDER BY active DESC, d.code`),
    query(`SELECT semester, COUNT(*)::int AS count FROM students WHERE status = 'active'
      GROUP BY semester ORDER BY semester`),
    query(`SELECT status::text, COUNT(*)::int AS count FROM students GROUP BY status`),
    query(`SELECT letter_grade(marks) AS grade, COUNT(*)::int AS count FROM enrollments
      WHERE marks IS NOT NULL GROUP BY 1`),
    query(`SELECT EXTRACT(YEAR FROM admission_date)::int AS year, COUNT(*)::int AS count FROM students
      GROUP BY 1 ORDER BY 1`),
    query(`SELECT s.id, s.enrollment_no, s.first_name || ' ' || s.last_name AS name, d.code AS department_code,
        s.semester, r.cgpa
      FROM students s JOIN departments d ON d.id = s.department_id
      JOIN student_results r ON r.student_id = s.id
      WHERE s.status = 'active' AND r.credits_completed >= 12
      ORDER BY r.cgpa DESC, s.enrollment_no LIMIT 5`),
  ]);

  const semesters = Array.from({ length: 8 }, (_, i) => ({
    semester: i + 1,
    count: bySemester.rows.find((r) => r.semester === i + 1)?.count ?? 0,
  }));
  const statusOrder = ['active', 'graduated', 'suspended', 'withdrawn'];
  const gradeCounts = Object.fromEntries(grades.rows.map((g) => [g.grade, g.count]));

  return {
    totals: totals.rows[0],
    byDepartment: byDept.rows,
    bySemester: semesters,
    byStatus: statusOrder.map((s) => ({ status: s, count: byStatus.rows.find((r) => r.status === s)?.count ?? 0 })),
    gradeDistribution: GRADE_ORDER.map((g) => ({ grade: g, count: gradeCounts[g] ?? 0 })),
    admissionsByYear: admissions.rows,
    topStudents: top.rows,
    generatedAt: new Date().toISOString(),
  };
}

// GET /api/dashboard  (cached in Redis for 60 seconds; writes invalidate it)
dashboardRouter.get('/', async (req, res) => {
  const { value, cached: fromCache } = await cached(CACHE_KEYS.dashboard, 60, buildStats);
  let recentActivity = [];
  if (req.user.role !== 'viewer') {
    const { rows } = await query(
      `SELECT id, username, action, entity, entity_id, details, created_at FROM audit_logs
       ORDER BY created_at DESC, id DESC LIMIT 8`,
    );
    recentActivity = rows;
  }
  res.set('X-Cache', fromCache ? 'HIT' : 'MISS');
  res.json({ ...value, recentActivity, cache: fromCache ? 'hit' : 'miss' });
});
