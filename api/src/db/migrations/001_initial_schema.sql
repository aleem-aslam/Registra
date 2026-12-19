-- Student Information System: initial schema

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE student_status AS ENUM ('active', 'graduated', 'suspended', 'withdrawn');
CREATE TYPE user_role AS ENUM ('admin', 'staff', 'viewer');

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Departments -----------------------------------------------------------------
CREATE TABLE departments (
  id                  SERIAL PRIMARY KEY,
  code                VARCHAR(10)  NOT NULL UNIQUE,
  name                VARCHAR(100) NOT NULL UNIQUE,
  program_code        CHAR(4)      NOT NULL CHECK (program_code ~ '^\d{4}$'),
  head_of_department  VARCHAR(100),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Students --------------------------------------------------------------------
CREATE TABLE students (
  id              SERIAL PRIMARY KEY,
  enrollment_no   VARCHAR(13)    NOT NULL UNIQUE CHECK (enrollment_no ~ '^\d{2}-\d{6}-\d{3}$'),
  first_name      VARCHAR(50)    NOT NULL,
  last_name       VARCHAR(50)    NOT NULL,
  email           CITEXT         NOT NULL UNIQUE,
  phone           VARCHAR(20),
  gender          CHAR(1)        CHECK (gender IN ('M', 'F')),
  date_of_birth   DATE,
  department_id   INT            NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  semester        SMALLINT       NOT NULL CHECK (semester BETWEEN 1 AND 8),
  status          student_status NOT NULL DEFAULT 'active',
  admission_date  DATE           NOT NULL DEFAULT CURRENT_DATE,
  city            VARCHAR(50),
  address         VARCHAR(255),
  created_at      TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE TRIGGER students_set_updated_at
  BEFORE UPDATE ON students FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX students_department_idx ON students (department_id);
CREATE INDEX students_semester_idx   ON students (semester);
CREATE INDEX students_status_idx     ON students (status);
CREATE INDEX students_name_trgm_idx  ON students USING gin ((first_name || ' ' || last_name) gin_trgm_ops);

-- Courses ---------------------------------------------------------------------
CREATE TABLE courses (
  id             SERIAL PRIMARY KEY,
  code           VARCHAR(12)  NOT NULL UNIQUE,
  title          VARCHAR(120) NOT NULL,
  credit_hours   SMALLINT     NOT NULL CHECK (credit_hours BETWEEN 1 AND 4),
  department_id  INT          NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  semester       SMALLINT     NOT NULL CHECK (semester BETWEEN 1 AND 8),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX courses_department_idx ON courses (department_id, semester);

-- Enrollments (course registrations with results) ------------------------------
CREATE TABLE enrollments (
  id           SERIAL PRIMARY KEY,
  student_id   INT          NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id    INT          NOT NULL REFERENCES courses(id)  ON DELETE RESTRICT,
  term         VARCHAR(20)  NOT NULL CHECK (term ~ '^(Spring|Summer|Fall) \d{4}$'),
  marks        NUMERIC(5,2) CHECK (marks BETWEEN 0 AND 100),
  attendance   NUMERIC(5,2) CHECK (attendance BETWEEN 0 AND 100),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_id)
);

CREATE TRIGGER enrollments_set_updated_at
  BEFORE UPDATE ON enrollments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX enrollments_course_idx ON enrollments (course_id);

-- Users & audit trail -----------------------------------------------------------
CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  username       CITEXT       NOT NULL UNIQUE CHECK (username ~ '^[A-Za-z0-9._-]{3,30}$'),
  full_name      VARCHAR(100) NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  role           user_role    NOT NULL DEFAULT 'viewer',
  is_active      BOOLEAN      NOT NULL DEFAULT true,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  username    VARCHAR(50),
  action      VARCHAR(30) NOT NULL,
  entity      VARCHAR(30) NOT NULL,
  entity_id   VARCHAR(40),
  details     JSONB,
  ip_address  VARCHAR(45),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_entity_idx  ON audit_logs (entity, action);

-- Grading -----------------------------------------------------------------------
-- Keep in sync with api/src/grades.js
CREATE FUNCTION grade_point(m NUMERIC) RETURNS NUMERIC
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN m IS NULL THEN NULL
    WHEN m >= 85 THEN 4.00
    WHEN m >= 80 THEN 3.67
    WHEN m >= 75 THEN 3.33
    WHEN m >= 71 THEN 3.00
    WHEN m >= 68 THEN 2.67
    WHEN m >= 64 THEN 2.33
    WHEN m >= 61 THEN 2.00
    WHEN m >= 58 THEN 1.67
    WHEN m >= 54 THEN 1.33
    WHEN m >= 50 THEN 1.00
    ELSE 0.00
  END
$$;

CREATE FUNCTION letter_grade(m NUMERIC) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN m IS NULL THEN NULL
    WHEN m >= 85 THEN 'A'
    WHEN m >= 80 THEN 'A-'
    WHEN m >= 75 THEN 'B+'
    WHEN m >= 71 THEN 'B'
    WHEN m >= 68 THEN 'B-'
    WHEN m >= 64 THEN 'C+'
    WHEN m >= 61 THEN 'C'
    WHEN m >= 58 THEN 'C-'
    WHEN m >= 54 THEN 'D+'
    WHEN m >= 50 THEN 'D'
    ELSE 'F'
  END
$$;

-- Per-student academic summary (CGPA over graded courses)
CREATE VIEW student_results AS
SELECT
  e.student_id,
  ROUND(
    SUM(grade_point(e.marks) * c.credit_hours)
      / NULLIF(SUM(c.credit_hours) FILTER (WHERE e.marks IS NOT NULL), 0),
    2) AS cgpa,
  COALESCE(SUM(c.credit_hours) FILTER (WHERE e.marks >= 50), 0)::int AS credits_completed,
  COUNT(*) FILTER (WHERE e.marks IS NULL)::int AS courses_in_progress,
  ROUND(AVG(e.attendance), 1) AS avg_attendance
FROM enrollments e
JOIN courses c ON c.id = e.course_id
GROUP BY e.student_id;
