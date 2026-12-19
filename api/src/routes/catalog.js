// Departments and courses (the academic catalog)
import { Router } from 'express';
import { query } from '../db.js';
import { requireRole } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { validate, idParam, likePattern } from '../validate.js';
import { audit, diff } from '../audit.js';
import { invalidate, CACHE_KEYS } from '../cache.js';

// ---- Departments ----

const departmentSchema = {
  code: { type: 'string', required: true, max: 10, pattern: /^[A-Z][A-Z0-9]{1,9}$/, message: 'Code must be 2-10 capital letters/digits, e.g. CS', label: 'Code' },
  name: { type: 'string', required: true, max: 100, label: 'Name' },
  program_code: { type: 'string', required: true, pattern: /^\d{4}$/, message: 'Program code must be 4 digits', label: 'Program code' },
  head_of_department: { type: 'string', max: 100, label: 'Head of department' },
};
const DEPT_FIELDS = Object.keys(departmentSchema);

export const departmentsRouter = Router();

departmentsRouter.get('/', async (req, res) => {
  const { rows } = await query(`
    SELECT d.*,
      (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id)::int AS student_count,
      (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id AND s.status = 'active')::int AS active_count,
      (SELECT COUNT(*) FROM courses c WHERE c.department_id = d.id)::int AS course_count,
      (SELECT ROUND(AVG(r.cgpa), 2) FROM student_results r JOIN students s ON s.id = r.student_id
        WHERE s.department_id = d.id AND s.status = 'active') AS avg_cgpa
    FROM departments d ORDER BY d.name`);
  res.json({ data: rows });
});

departmentsRouter.post('/', requireRole('admin'), async (req, res) => {
  const data = validate(departmentSchema, { ...req.body, code: String(req.body?.code ?? '').toUpperCase() });
  const { rows } = await query(
    `INSERT INTO departments (code, name, program_code, head_of_department) VALUES ($1, $2, $3, $4) RETURNING *`,
    DEPT_FIELDS.map((f) => data[f]),
  );
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'create', 'department', rows[0].id, { code: data.code, name: data.name });
  res.status(201).json(rows[0]);
});

departmentsRouter.put('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id, 'Department');
  const data = validate(departmentSchema, { ...req.body, code: String(req.body?.code ?? '').toUpperCase() });
  const before = await query('SELECT * FROM departments WHERE id = $1', [id]);
  if (!before.rows[0]) throw notFound('Department');
  const { rows } = await query(
    `UPDATE departments SET code = $1, name = $2, program_code = $3, head_of_department = $4 WHERE id = $5 RETURNING *`,
    [...DEPT_FIELDS.map((f) => data[f]), id],
  );
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'update', 'department', id, { code: data.code, changes: diff(before.rows[0], rows[0], DEPT_FIELDS) });
  res.json(rows[0]);
});

departmentsRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id, 'Department');
  const usage = await query(
    `SELECT (SELECT COUNT(*) FROM students WHERE department_id = $1)::int AS students,
            (SELECT COUNT(*) FROM courses WHERE department_id = $1)::int AS courses`,
    [id],
  );
  const { students, courses } = usage.rows[0];
  if (students || courses) {
    throw new HttpError(409, `This department still has ${students} student(s) and ${courses} course(s). Move or delete them first.`);
  }
  const { rows } = await query('DELETE FROM departments WHERE id = $1 RETURNING code, name', [id]);
  if (!rows[0]) throw notFound('Department');
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'delete', 'department', id, rows[0]);
  res.status(204).end();
});

// ---- Courses ----

const courseSchema = {
  code: { type: 'string', required: true, max: 12, pattern: /^[A-Z]{2,5}-\d{3}$/, message: 'Code must look like CSC-210', label: 'Code' },
  title: { type: 'string', required: true, max: 120, label: 'Title' },
  credit_hours: { type: 'int', required: true, min: 1, max: 4, label: 'Credit hours' },
  department_id: { type: 'int', required: true, min: 1, label: 'Department' },
  semester: { type: 'int', required: true, min: 1, max: 8, label: 'Semester' },
};
const COURSE_FIELDS = Object.keys(courseSchema);

export const coursesRouter = Router();

coursesRouter.get('/', async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.department && Number.isInteger(Number(req.query.department))) {
    params.push(Number(req.query.department));
    where.push(`c.department_id = $${params.length}`);
  }
  if (req.query.semester && Number.isInteger(Number(req.query.semester))) {
    params.push(Number(req.query.semester));
    where.push(`c.semester = $${params.length}`);
  }
  if (req.query.q && String(req.query.q).trim()) {
    params.push(likePattern(String(req.query.q).trim()));
    where.push(`(c.code ILIKE $${params.length} OR c.title ILIKE $${params.length})`);
  }
  const { rows } = await query(
    `SELECT c.*, d.code AS department_code, d.name AS department_name,
       COUNT(e.id)::int AS enrolled,
       COUNT(e.id) FILTER (WHERE e.marks IS NULL)::int AS in_progress,
       ROUND(AVG(e.marks), 1) AS avg_marks,
       ROUND(100.0 * COUNT(e.id) FILTER (WHERE e.marks >= 50) / NULLIF(COUNT(e.marks), 0), 1) AS pass_rate
     FROM courses c
     JOIN departments d ON d.id = c.department_id
     LEFT JOIN enrollments e ON e.course_id = c.id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     GROUP BY c.id, d.id
     ORDER BY d.code, c.semester, c.code`,
    params,
  );
  res.json({ data: rows });
});

async function ensureDepartment(id) {
  const { rows } = await query('SELECT id FROM departments WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(422, 'Please correct the highlighted fields', { department_id: 'Department does not exist' });
}

coursesRouter.post('/', requireRole('admin'), async (req, res) => {
  const data = validate(courseSchema, { ...req.body, code: String(req.body?.code ?? '').toUpperCase() });
  await ensureDepartment(data.department_id);
  const { rows } = await query(
    `INSERT INTO courses (code, title, credit_hours, department_id, semester) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    COURSE_FIELDS.map((f) => data[f]),
  );
  await audit(req, 'create', 'course', rows[0].id, { code: data.code, title: data.title });
  res.status(201).json(rows[0]);
});

coursesRouter.put('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id, 'Course');
  const data = validate(courseSchema, { ...req.body, code: String(req.body?.code ?? '').toUpperCase() });
  await ensureDepartment(data.department_id);
  const before = await query('SELECT * FROM courses WHERE id = $1', [id]);
  if (!before.rows[0]) throw notFound('Course');
  const { rows } = await query(
    `UPDATE courses SET code = $1, title = $2, credit_hours = $3, department_id = $4, semester = $5 WHERE id = $6 RETURNING *`,
    [...COURSE_FIELDS.map((f) => data[f]), id],
  );
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'update', 'course', id, { code: data.code, changes: diff(before.rows[0], rows[0], COURSE_FIELDS) });
  res.json(rows[0]);
});

coursesRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id, 'Course');
  const usage = await query('SELECT COUNT(*)::int AS n FROM enrollments WHERE course_id = $1', [id]);
  if (usage.rows[0].n) throw new HttpError(409, `${usage.rows[0].n} student(s) are registered in this course. Remove those registrations first.`);
  const { rows } = await query('DELETE FROM courses WHERE id = $1 RETURNING code, title', [id]);
  if (!rows[0]) throw notFound('Course');
  await audit(req, 'delete', 'course', id, rows[0]);
  res.status(204).end();
});
