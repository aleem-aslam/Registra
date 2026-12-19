import express, { Router } from 'express';
import { query, tx } from '../db.js';
import { requireRole } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { validate, idParam, pagination, likePattern } from '../validate.js';
import { audit, diff } from '../audit.js';
import { invalidate, CACHE_KEYS } from '../cache.js';
import { gradeFor, computeGpa, standing, termSortKey } from '../grades.js';
import { toCsv, parseCsvObjects } from '../csv.js';

export const STATUSES = ['active', 'graduated', 'suspended', 'withdrawn'];

const studentSchema = {
  enrollment_no: {
    type: 'string', required: true, label: 'Enrollment number',
    pattern: /^\d{2}-\d{6}-\d{3}$/, message: 'Enrollment number must look like 01-134229-001',
  },
  first_name: { type: 'string', required: true, max: 50, label: 'First name' },
  last_name: { type: 'string', required: true, max: 50, label: 'Last name' },
  email: { type: 'email', required: true, max: 120, label: 'Email' },
  phone: { type: 'string', max: 20, label: 'Phone', pattern: /^\+?[0-9][0-9\- ]{6,19}$/, message: 'Phone may contain digits, spaces, dashes and a leading +' },
  gender: { type: 'string', enum: ['M', 'F'], label: 'Gender' },
  date_of_birth: { type: 'date', past: true, label: 'Date of birth' },
  department_id: { type: 'int', required: true, min: 1, label: 'Department' },
  semester: { type: 'int', required: true, min: 1, max: 8, label: 'Semester' },
  status: { type: 'string', enum: STATUSES, default: 'active', label: 'Status' },
  admission_date: { type: 'date', required: true, label: 'Admission date' },
  city: { type: 'string', max: 50, label: 'City' },
  address: { type: 'string', max: 255, label: 'Address' },
};
const FIELDS = Object.keys(studentSchema);

const SORTS = {
  name: `s.first_name || ' ' || s.last_name`,
  enrollment_no: 's.enrollment_no',
  department: 'd.code',
  semester: 's.semester',
  cgpa: 'r.cgpa',
  status: 's.status',
  admission_date: 's.admission_date',
  updated_at: 's.updated_at',
};

const BASE_SELECT = `
  SELECT s.id, s.enrollment_no, s.first_name, s.last_name, s.email, s.phone, s.gender, s.date_of_birth,
         s.semester, s.status, s.admission_date, s.city, s.address, s.created_at, s.updated_at,
         d.id AS department_id, d.code AS department_code, d.name AS department_name,
         r.cgpa, COALESCE(r.credits_completed, 0) AS credits_completed, r.avg_attendance
  FROM students s
  JOIN departments d ON d.id = s.department_id
  LEFT JOIN student_results r ON r.student_id = s.id`;

function buildFilters(q) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (q.q && String(q.q).trim()) {
    params.push(likePattern(String(q.q).trim()));
    const p = `$${params.length}`;
    where.push(`(s.first_name || ' ' || s.last_name ILIKE ${p} OR s.enrollment_no ILIKE ${p} OR s.email ILIKE ${p})`);
  }
  if (q.department && Number.isInteger(Number(q.department))) add('s.department_id = ?', Number(q.department));
  if (q.semester && Number.isInteger(Number(q.semester))) add('s.semester = ?', Number(q.semester));
  if (q.status && STATUSES.includes(q.status)) add('s.status = ?', q.status);
  if (q.standing === 'probation') where.push('r.cgpa < 2');
  if (q.standing === 'excellent') where.push('r.cgpa >= 3.5');
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

function orderBy(q) {
  const expr = SORTS[q.sort] || SORTS.name;
  const dir = q.order === 'desc' ? 'DESC' : 'ASC';
  return `ORDER BY ${expr} ${dir} NULLS LAST, s.id ${dir}`;
}

async function loadStudent(id) {
  const { rows } = await query(`${BASE_SELECT} WHERE s.id = $1`, [id]);
  if (!rows[0]) throw notFound('Student');
  return rows[0];
}

async function ensureDepartment(id) {
  const { rows } = await query('SELECT id FROM departments WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(422, 'Please correct the highlighted fields', { department_id: 'Department does not exist' });
}

export const studentsRouter = Router();

// GET /api/students
studentsRouter.get('/', async (req, res) => {
  const { page, pageSize, offset } = pagination(req.query, 20);
  const { where, params } = buildFilters(req.query);
  const [list, count] = await Promise.all([
    query(`${BASE_SELECT} ${where} ${orderBy(req.query)} LIMIT ${pageSize} OFFSET ${offset}`, params),
    query(`SELECT COUNT(*)::int AS total FROM students s LEFT JOIN student_results r ON r.student_id = s.id ${where}`, params),
  ]);
  res.json({ data: list.rows, total: count.rows[0].total, page, pageSize });
});

// GET /api/students/export  (CSV of the current filter)
studentsRouter.get('/export', async (req, res) => {
  const { where, params } = buildFilters(req.query);
  const { rows } = await query(`${BASE_SELECT} ${where} ${orderBy(req.query)} LIMIT 20000`, params);
  const csv = toCsv(rows.map((r) => ({ ...r, department_code: r.department_code })), [
    { key: 'enrollment_no', header: 'enrollment_no' },
    { key: 'first_name', header: 'first_name' },
    { key: 'last_name', header: 'last_name' },
    { key: 'email', header: 'email' },
    { key: 'phone', header: 'phone' },
    { key: 'gender', header: 'gender' },
    { key: 'date_of_birth', header: 'date_of_birth' },
    { key: 'department_code', header: 'department_code' },
    { key: 'semester', header: 'semester' },
    { key: 'status', header: 'status' },
    { key: 'admission_date', header: 'admission_date' },
    { key: 'city', header: 'city' },
    { key: 'address', header: 'address' },
    { key: 'cgpa', header: 'cgpa' },
    { key: 'credits_completed', header: 'credits_completed' },
  ]);
  await audit(req, 'export', 'student', null, { rows: rows.length });
  const stamp = new Date().toISOString().slice(0, 10);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="students-${stamp}.csv"`);
  res.send(csv);
});

// POST /api/students/import  (text/csv body, all-or-nothing upsert by enrollment number)
studentsRouter.post(
  '/import',
  requireRole('admin', 'staff'),
  express.text({ type: ['text/csv', 'text/plain', 'application/csv'], limit: '2mb' }),
  async (req, res) => {
    if (typeof req.body !== 'string' || !req.body.trim()) throw new HttpError(400, 'Upload a CSV file with a header row');
    let parsed;
    try {
      parsed = parseCsvObjects(req.body);
    } catch (err) {
      throw new HttpError(400, `CSV could not be read: ${err.message}`);
    }
    const required = ['enrollment_no', 'first_name', 'last_name', 'email', 'department_code', 'semester', 'admission_date'];
    const missing = required.filter((h) => !parsed.headers.includes(h));
    if (missing.length) throw new HttpError(400, `Missing column(s): ${missing.join(', ')}`);
    if (!parsed.rows.length) throw new HttpError(400, 'The file has no data rows');
    if (parsed.rows.length > 5000) throw new HttpError(400, 'At most 5000 rows can be imported at once');

    const depts = await query('SELECT id, code FROM departments');
    const deptByCode = Object.fromEntries(depts.rows.map((d) => [d.code.toUpperCase(), d.id]));

    const errors = [];
    const records = [];
    const seenEnrollment = new Map();
    const seenEmail = new Map();
    for (const { line, data } of parsed.rows) {
      const deptId = deptByCode[(data.department_code || '').toUpperCase()];
      try {
        let rec;
        try {
          rec = validate(studentSchema, { ...data, department_id: deptId ?? 1, status: data.status || 'active' });
        } catch (err) {
          if (!(err instanceof HttpError)) throw err;
          // Report every problem in the row, not just the first one
          if (!deptId) err.details = { department_code: `Unknown department code "${data.department_code}"`, ...err.details };
          throw err;
        }
        if (!deptId) throw new HttpError(422, '', { department_code: `Unknown department code "${data.department_code}"` });
        if (seenEnrollment.has(rec.enrollment_no)) throw new HttpError(422, '', { enrollment_no: `Duplicate of line ${seenEnrollment.get(rec.enrollment_no)}` });
        if (seenEmail.has(rec.email)) throw new HttpError(422, '', { email: `Duplicate of line ${seenEmail.get(rec.email)}` });
        seenEnrollment.set(rec.enrollment_no, line);
        seenEmail.set(rec.email, line);
        records.push({ line, rec });
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        errors.push({ line, errors: err.details });
      }
    }
    if (errors.length) {
      return res.status(422).json({ error: `${errors.length} row(s) have errors. Nothing was imported.`, rows: errors.slice(0, 50) });
    }

    let inserted = 0;
    let updated = 0;
    await tx(async (client) => {
      for (const { line, rec } of records) {
        try {
          const r = await client.query(
            `INSERT INTO students (${FIELDS.join(', ')})
             VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(', ')})
             ON CONFLICT (enrollment_no) DO UPDATE SET
               ${FIELDS.filter((f) => f !== 'enrollment_no').map((f) => `${f} = EXCLUDED.${f}`).join(', ')}
             RETURNING (xmax = 0) AS inserted`,
            FIELDS.map((f) => rec[f]),
          );
          if (r.rows[0].inserted) inserted++;
          else updated++;
        } catch (err) {
          if (err.code === '23505') throw new HttpError(409, `Line ${line}: the email ${rec.email} belongs to another student. Nothing was imported.`);
          throw err;
        }
      }
    });
    await invalidate(CACHE_KEYS.dashboard);
    await audit(req, 'import', 'student', null, { inserted, updated });
    res.json({ inserted, updated });
  },
);

// GET /api/students/:id  (profile + academic record)
studentsRouter.get('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'Student');
  const student = await loadStudent(id);
  const { rows } = await query(
    `SELECT e.id, e.term, e.marks, e.attendance, e.course_id, c.code, c.title, c.credit_hours, c.semester
     FROM enrollments e JOIN courses c ON c.id = e.course_id
     WHERE e.student_id = $1`,
    [id],
  );
  const enrollments = rows
    .map((e) => ({ ...e, grade: gradeFor(e.marks) }))
    .sort((a, b) => termSortKey(a.term) - termSortKey(b.term) || a.code.localeCompare(b.code));

  const termMap = new Map();
  for (const e of enrollments) {
    if (!termMap.has(e.term)) termMap.set(e.term, []);
    termMap.get(e.term).push(e);
  }
  const terms = [...termMap.entries()].map(([term, items]) => {
    const { gpa, credits } = computeGpa(items.map((i) => ({ marks: i.marks, creditHours: i.credit_hours })));
    return { term, sgpa: gpa, credits, courses: items.length, inProgress: items.some((i) => i.marks === null) };
  });

  res.json({ ...student, standing: standing(student.cgpa), enrollments, terms });
});

// POST /api/students
studentsRouter.post('/', requireRole('admin', 'staff'), async (req, res) => {
  const data = validate(studentSchema, req.body);
  await ensureDepartment(data.department_id);
  const { rows } = await query(
    `INSERT INTO students (${FIELDS.join(', ')}) VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    FIELDS.map((f) => data[f]),
  );
  const student = await loadStudent(rows[0].id);
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'create', 'student', student.id, { enrollment_no: student.enrollment_no, name: `${student.first_name} ${student.last_name}` });
  res.status(201).json(student);
});

// PUT /api/students/:id
studentsRouter.put('/:id', requireRole('admin', 'staff'), async (req, res) => {
  const id = idParam(req.params.id, 'Student');
  const before = await loadStudent(id);
  const data = validate(studentSchema, req.body);
  await ensureDepartment(data.department_id);
  await query(
    `UPDATE students SET ${FIELDS.map((f, i) => `${f} = $${i + 1}`).join(', ')} WHERE id = $${FIELDS.length + 1}`,
    [...FIELDS.map((f) => data[f]), id],
  );
  const after = await loadStudent(id);
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'update', 'student', id, { enrollment_no: after.enrollment_no, changes: diff(before, after, FIELDS) });
  res.json(after);
});

// DELETE /api/students/:id  (admin only; enrollments are removed with the student)
studentsRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id, 'Student');
  const { rows } = await query('DELETE FROM students WHERE id = $1 RETURNING enrollment_no, first_name, last_name', [id]);
  if (!rows[0]) throw notFound('Student');
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'delete', 'student', id, { enrollment_no: rows[0].enrollment_no, name: `${rows[0].first_name} ${rows[0].last_name}` });
  res.status(204).end();
});

// ---- Enrollments (course registrations & results) ----

const enrollmentSchema = {
  course_id: { type: 'int', required: true, min: 1, label: 'Course' },
  term: { type: 'string', required: true, pattern: /^(Spring|Summer|Fall) \d{4}$/, message: 'Term must look like "Fall 2026"', label: 'Term' },
  marks: { type: 'number', min: 0, max: 100, label: 'Marks' },
  attendance: { type: 'number', min: 0, max: 100, label: 'Attendance' },
};

// POST /api/students/:id/enrollments
studentsRouter.post('/:id/enrollments', requireRole('admin', 'staff'), async (req, res) => {
  const studentId = idParam(req.params.id, 'Student');
  const student = await loadStudent(studentId);
  const data = validate(enrollmentSchema, req.body);
  const course = await query('SELECT id, code FROM courses WHERE id = $1', [data.course_id]);
  if (!course.rows[0]) throw new HttpError(422, 'Please correct the highlighted fields', { course_id: 'Course does not exist' });
  const { rows } = await query(
    `INSERT INTO enrollments (student_id, course_id, term, marks, attendance) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [studentId, data.course_id, data.term, data.marks, data.attendance],
  );
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'create', 'enrollment', rows[0].id, { enrollment_no: student.enrollment_no, course: course.rows[0].code, term: data.term });
  res.status(201).json({ id: rows[0].id });
});

export const enrollmentsRouter = Router();

const resultSchema = {
  term: enrollmentSchema.term,
  marks: enrollmentSchema.marks,
  attendance: enrollmentSchema.attendance,
};

// PUT /api/enrollments/:id  (update term, marks, attendance)
enrollmentsRouter.put('/:id', requireRole('admin', 'staff'), async (req, res) => {
  const id = idParam(req.params.id, 'Enrollment');
  const data = validate(resultSchema, req.body);
  const before = await query(
    `SELECT e.*, s.enrollment_no, c.code FROM enrollments e
     JOIN students s ON s.id = e.student_id JOIN courses c ON c.id = e.course_id WHERE e.id = $1`,
    [id],
  );
  if (!before.rows[0]) throw notFound('Enrollment');
  await query('UPDATE enrollments SET term = $1, marks = $2, attendance = $3 WHERE id = $4', [data.term, data.marks, data.attendance, id]);
  await invalidate(CACHE_KEYS.dashboard);
  const b = before.rows[0];
  await audit(req, 'update', 'enrollment', id, {
    enrollment_no: b.enrollment_no,
    course: b.code,
    changes: diff(b, data, ['term', 'marks', 'attendance']),
  });
  res.json({ id, ...data, grade: gradeFor(data.marks) });
});

// DELETE /api/enrollments/:id
enrollmentsRouter.delete('/:id', requireRole('admin', 'staff'), async (req, res) => {
  const id = idParam(req.params.id, 'Enrollment');
  const { rows } = await query(
    `DELETE FROM enrollments e USING students s, courses c
     WHERE e.id = $1 AND s.id = e.student_id AND c.id = e.course_id
     RETURNING s.enrollment_no, c.code, e.term`,
    [id],
  );
  if (!rows[0]) throw notFound('Enrollment');
  await invalidate(CACHE_KEYS.dashboard);
  await audit(req, 'delete', 'enrollment', id, rows[0]);
  res.status(204).end();
});
