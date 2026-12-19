// Seeds default user accounts and realistic (fictional) demo data.
// Deterministic: the same data is generated on every fresh database.
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { logger } from '../logger.js';

// ---- deterministic random numbers (mulberry32) ----
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = rng(20261214);
const pick = (arr) => arr[Math.floor(random() * arr.length)];
const intBetween = (min, max) => min + Math.floor(random() * (max - min + 1));
const normal = (mean, sd) => {
  const u = 1 - random();
  const v = random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// ---- reference data ----
const DEPARTMENTS = [
  {
    code: 'CS', name: 'Computer Science', program: '1342', prefix: 'CSC', head: 'Dr. Asif Raza', weight: 0.25,
    courses: [
      ['Programming Fundamentals', 4], ['Discrete Structures', 3],
      ['Object Oriented Programming', 4], ['Calculus and Analytical Geometry', 3],
      ['Data Structures and Algorithms', 4], ['Digital Logic Design', 3],
      ['Database Systems', 4], ['Computer Organization and Assembly Language', 3],
      ['Operating Systems', 4], ['Theory of Automata', 3],
      ['Computer Networks', 4], ['Design and Analysis of Algorithms', 3],
      ['Artificial Intelligence', 3], ['Compiler Construction', 3],
      ['Parallel and Distributed Computing', 3], ['Final Year Project', 3],
    ],
  },
  {
    code: 'SE', name: 'Software Engineering', program: '1331', prefix: 'SEN', head: 'Dr. Sana Malik', weight: 0.2,
    courses: [
      ['Introduction to Software Engineering', 3], ['Programming Fundamentals', 4],
      ['Object Oriented Programming', 4], ['Linear Algebra', 3],
      ['Data Structures', 4], ['Software Requirements Engineering', 3],
      ['Database Systems', 4], ['Software Design and Architecture', 3],
      ['Web Engineering', 3], ['Software Construction and Development', 3],
      ['Software Quality Engineering', 3], ['Human Computer Interaction', 3],
      ['Software Project Management', 3], ['DevOps and Cloud Computing', 3],
      ['Formal Methods in Software Engineering', 3], ['Final Year Project', 3],
    ],
  },
  {
    code: 'IT', name: 'Information Technology', program: '1352', prefix: 'ITC', head: 'Dr. Kamran Shah', weight: 0.22,
    courses: [
      ['Introduction to Information Technology', 3], ['Programming Fundamentals', 4],
      ['Object Oriented Programming', 4], ['Probability and Statistics', 3],
      ['Data Structures', 4], ['Data Communication and Networks', 3],
      ['Database Administration', 3], ['Operating Systems', 3],
      ['Web Technologies', 3], ['System and Network Administration', 3],
      ['Information Security', 3], ['Cloud Computing', 3],
      ['Virtual Systems and Services', 3], ['Mobile Application Development', 3],
      ['IT Project Management', 3], ['Final Year Project', 3],
    ],
  },
  {
    code: 'EE', name: 'Electrical Engineering', program: '1312', prefix: 'EEN', head: 'Dr. Nadia Hussain', weight: 0.15,
    courses: [
      ['Linear Circuit Analysis', 4], ['Applied Physics', 3],
      ['Electronic Devices and Circuits', 4], ['Differential Equations', 3],
      ['Digital Logic Design', 4], ['Electrical Network Analysis', 3],
      ['Signals and Systems', 3], ['Electromagnetic Field Theory', 3],
      ['Microprocessor Systems', 4], ['Probability and Random Variables', 3],
      ['Communication Systems', 3], ['Control Systems', 4],
      ['Power Electronics', 3], ['Digital Signal Processing', 3],
      ['Power System Analysis', 3], ['Final Year Project', 3],
    ],
  },
  {
    code: 'BBA', name: 'Business Administration', program: '1322', prefix: 'BBA', head: 'Dr. Imran Qureshi', weight: 0.18,
    courses: [
      ['Principles of Management', 3], ['Financial Accounting', 3],
      ['Microeconomics', 3], ['Business Mathematics', 3],
      ['Principles of Marketing', 3], ['Macroeconomics', 3],
      ['Cost Accounting', 3], ['Organizational Behaviour', 3],
      ['Financial Management', 3], ['Human Resource Management', 3],
      ['Business Research Methods', 3], ['Operations Management', 3],
      ['Strategic Management', 3], ['Entrepreneurship', 3],
      ['International Business', 3], ['Final Project', 3],
    ],
  },
];

const MALE = ['Ahmed', 'Ali', 'Hassan', 'Hamza', 'Usman', 'Saad', 'Zain', 'Fahad', 'Omar', 'Haris', 'Talha', 'Danish',
  'Faizan', 'Shahzaib', 'Rehan', 'Asad', 'Junaid', 'Waqas', 'Arslan', 'Moiz', 'Areeb', 'Abdullah', 'Ibrahim', 'Yasir',
  'Noman', 'Taimoor', 'Sami', 'Kashif', 'Hammad', 'Shayan'];
const FEMALE = ['Ayesha', 'Fatima', 'Zainab', 'Hira', 'Maryam', 'Sana', 'Amna', 'Iqra', 'Mahnoor', 'Laiba', 'Rabia',
  'Sara', 'Hafsa', 'Anum', 'Komal', 'Noor', 'Areeba', 'Aiman', 'Eman', 'Maham', 'Mehwish', 'Rida', 'Saba', 'Javeria',
  'Kinza', 'Alishba', 'Zoya', 'Minahil', 'Arooj', 'Bushra'];
const LAST = ['Khan', 'Ahmed', 'Ali', 'Malik', 'Hussain', 'Raza', 'Qureshi', 'Butt', 'Chaudhry', 'Sheikh', 'Akhtar',
  'Iqbal', 'Abbasi', 'Siddiqui', 'Javed', 'Mirza', 'Shah', 'Awan', 'Bhatti', 'Rana', 'Tariq', 'Aslam', 'Haider',
  'Nawaz', 'Rehman', 'Saeed', 'Anwar', 'Farooq', 'Zafar', 'Gillani'];
const CITIES = ['Islamabad', 'Rawalpindi', 'Lahore', 'Karachi', 'Peshawar', 'Multan', 'Faisalabad', 'Quetta',
  'Abbottabad', 'Sialkot', 'Gujranwala', 'Hyderabad'];
const SECTORS = ['F-7', 'F-10', 'G-9', 'G-11', 'I-8', 'E-11', 'DHA Phase 2', 'Bahria Town', 'Gulberg', 'Model Town',
  'Satellite Town', 'Cantt'];

// Terms are numbered as year*2 (+1 for Fall). Current term: Fall 2026.
const CURRENT_TERM = 2026 * 2 + 1;
const termLabel = (idx) => `${idx % 2 === 1 ? 'Fall' : 'Spring'} ${Math.floor(idx / 2)}`;
const termStartDate = (idx) => `${Math.floor(idx / 2)}-${idx % 2 === 1 ? '09-01' : '02-01'}`;

const STUDENT_COUNT = 320;

async function seedUsers(client) {
  const { rows } = await client.query('SELECT COUNT(*)::int AS n FROM users');
  if (rows[0].n > 0) return;
  const accounts = [
    ['admin', 'System Administrator', 'admin', config.seed.adminPassword],
    ['registrar', 'Registrar Office', 'staff', config.seed.staffPassword],
    ['viewer', 'Read-only Auditor', 'viewer', config.seed.viewerPassword],
  ];
  for (const [username, fullName, role, password] of accounts) {
    await client.query(
      'INSERT INTO users (username, full_name, password_hash, role) VALUES ($1, $2, $3, $4)',
      [username, fullName, await bcrypt.hash(password, 10), role],
    );
  }
  logger.info('Default user accounts created', { users: accounts.map((a) => a[0]) });
}

async function seedDemoData(client) {
  const { rows } = await client.query('SELECT COUNT(*)::int AS n FROM departments');
  if (rows[0].n > 0 || !config.seed.demoData) return;

  // Departments and courses
  const deptIds = {};
  const coursesByDept = {};
  for (const d of DEPARTMENTS) {
    const res = await client.query(
      `INSERT INTO departments (code, name, program_code, head_of_department) VALUES ($1, $2, $3, $4) RETURNING id`,
      [d.code, d.name, d.program, d.head],
    );
    deptIds[d.code] = res.rows[0].id;
    coursesByDept[d.code] = [];
    for (let i = 0; i < d.courses.length; i++) {
      const semester = Math.floor(i / 2) + 1;
      const code = `${d.prefix}-${semester}${i % 2 === 0 ? '10' : '20'}`;
      const [title, credits] = d.courses[i];
      const c = await client.query(
        `INSERT INTO courses (code, title, credit_hours, department_id, semester) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [code, title, credits, deptIds[d.code], semester],
      );
      coursesByDept[d.code].push({ id: c.rows[0].id, semester });
    }
  }

  // Students
  const serials = {};
  const usedEmails = new Set();
  const students = [];
  for (let n = 0; n < STUDENT_COUNT; n++) {
    let r = random();
    const dept = DEPARTMENTS.find((d) => (r -= d.weight) < 0) || DEPARTMENTS[0];
    const graduated = n % 11 === 0;
    const semester = graduated ? 8 : intBetween(1, 8);
    const lastTerm = graduated ? CURRENT_TERM - 1 : CURRENT_TERM;
    const admissionTerm = lastTerm - (semester - 1);
    const year = Math.floor(admissionTerm / 2);

    let status = 'active';
    if (graduated) status = 'graduated';
    else if (semester > 2 && random() < 0.04) status = 'suspended';
    else if (semester > 1 && random() < 0.03) status = 'withdrawn';

    const female = random() < 0.45;
    const first = pick(female ? FEMALE : MALE);
    const last = pick(LAST);
    const serialKey = `${dept.program}${String(year).slice(2)}`;
    serials[serialKey] = (serials[serialKey] || 0) + 1;
    const enrollmentNo = `01-${serialKey}-${String(serials[serialKey]).padStart(3, '0')}`;

    let email = `${first}.${last}`.toLowerCase();
    let suffix = 1;
    while (usedEmails.has(email + (suffix > 1 ? suffix : ''))) suffix++;
    email += suffix > 1 ? suffix : '';
    usedEmails.add(email);

    const dobYear = year - 18 - (random() < 0.4 ? 1 : 0);
    const city = pick(CITIES);

    students.push({
      enrollmentNo, first, last,
      email: `${email}@student.sis.edu.pk`,
      phone: `+92-3${intBetween(0, 4)}${intBetween(0, 9)}-${String(intBetween(0, 9999999)).padStart(7, '0')}`,
      gender: female ? 'F' : 'M',
      dob: `${dobYear}-${String(intBetween(1, 12)).padStart(2, '0')}-${String(intBetween(1, 28)).padStart(2, '0')}`,
      deptCode: dept.code,
      semester, status, lastTerm,
      admissionDate: termStartDate(admissionTerm),
      city,
      address: `House ${intBetween(1, 450)}, Street ${intBetween(1, 60)}, ${pick(SECTORS)}, ${city}`,
      ability: clamp(normal(71, 9), 45, 95),
    });
  }

  const inserted = await client.query(
    `INSERT INTO students (enrollment_no, first_name, last_name, email, phone, gender, date_of_birth,
                           department_id, semester, status, admission_date, city, address)
     SELECT * FROM unnest($1::varchar[], $2::varchar[], $3::varchar[], $4::citext[], $5::varchar[], $6::char[],
                          $7::date[], $8::int[], $9::smallint[], $10::student_status[], $11::date[],
                          $12::varchar[], $13::varchar[])
     RETURNING id, enrollment_no`,
    [
      students.map((s) => s.enrollmentNo), students.map((s) => s.first), students.map((s) => s.last),
      students.map((s) => s.email), students.map((s) => s.phone), students.map((s) => s.gender),
      students.map((s) => s.dob), students.map((s) => deptIds[s.deptCode]), students.map((s) => s.semester),
      students.map((s) => s.status), students.map((s) => s.admissionDate), students.map((s) => s.city),
      students.map((s) => s.address),
    ],
  );
  const idByEnrollment = Object.fromEntries(inserted.rows.map((r) => [r.enrollment_no, r.id]));

  // Enrollments: completed semesters are graded, the current semester is in progress
  const e = { student: [], course: [], term: [], marks: [], attendance: [] };
  for (const s of students) {
    for (const course of coursesByDept[s.deptCode]) {
      if (course.semester > s.semester) continue;
      const current = course.semester === s.semester && s.status !== 'graduated';
      if (current && s.status !== 'active') continue; // suspended/withdrawn: no current registration
      e.student.push(idByEnrollment[s.enrollmentNo]);
      e.course.push(course.id);
      e.term.push(termLabel(s.lastTerm - (s.semester - course.semester)));
      e.marks.push(current ? null : Math.round(clamp(normal(s.ability, 8), 22, 99)));
      e.attendance.push(Math.round(clamp(normal(s.ability > 60 ? 89 : 78, 6), 55, 100)));
    }
  }
  await client.query(
    `INSERT INTO enrollments (student_id, course_id, term, marks, attendance)
     SELECT * FROM unnest($1::int[], $2::int[], $3::varchar[], $4::numeric[], $5::numeric[])`,
    [e.student, e.course, e.term, e.marks, e.attendance],
  );

  await client.query(
    `INSERT INTO audit_logs (username, action, entity, details) VALUES ('system', 'seed', 'database', $1)`,
    [JSON.stringify({ departments: DEPARTMENTS.length, students: students.length, enrollments: e.student.length })],
  );
  logger.info('Demo data seeded', {
    departments: DEPARTMENTS.length,
    courses: DEPARTMENTS.length * 16,
    students: students.length,
    enrollments: e.student.length,
  });
}

export async function seed(client) {
  await client.query('BEGIN');
  try {
    await seedUsers(client);
    await seedDemoData(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}
