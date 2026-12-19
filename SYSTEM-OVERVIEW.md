<img src="frontend/public/assets/img/favicon.svg" width="56" alt="Registra logo">

# Registra: System Overview

**Registra** is a student information system for a university registrar's office. Staff use it to keep student records, enter course results and see each student's CGPA, all in one place in the web browser.

The whole system runs in Docker, so it starts the same way on any computer with one command.

**Source code:** [github.com/aleem-aslam/Registra](https://github.com/aleem-aslam/Registra)

---

## Who uses it

| Role | Example user | What they can do |
|---|---|---|
| **Administrator** | IT or head of the records office | Everything, plus user accounts, the audit log, system status and the monitoring tools |
| **Staff** | Registrar's office staff | Add and edit students, register courses, enter marks |
| **Viewer** | Faculty or management | Look at records and reports only. Nothing can be changed |

Every page and button adapts to the role. A viewer never sees an Edit or Delete button.

### Getting an account

There is no public sign-up page, because student records are private. An administrator creates each account under **Users & roles**, chooses its role and gives the person their username and starting password. The person can then change the password under **My account**. Administrators can also deactivate an account, for example when someone leaves the office.

---

## Features

### Dashboard
- Six key numbers at the top: total students, active students, average CGPA, students on probation, courses offered and current registrations.
- **Grade distribution** as the main chart: how many results fall in each grade from A to F.
- Enrollment status (active, graduated, suspended, withdrawn), admissions by year, and students per department and per semester.
- Top performers and a feed of recent activity.
- Hover over any bar to see its exact value. Every chart can switch to a plain table.

### Student records
- Search by name, enrollment number or email.
- Filter by department, semester, status and academic standing (for example, everyone on probation).
- Sort by any column. Show 10, 20, 50 or 100 rows per page.
- Add, edit and delete students. Mistakes are shown next to the field that has them.
- **Import** many students at once from a CSV file. Every problem is listed with its line number.
- **Export** the current list to a CSV file for Excel.

### Student profile
- Personal details, current semester and status.
- CGPA, credits completed, number of courses and average attendance.
- A chart of the grade point average for each term (SGPA).
- The full academic record, grouped by term like a transcript, with letter grades.
- Register a new course and enter marks. The grade, SGPA and CGPA update automatically.

### Courses and departments
- The course catalogue: code, title, credit hours, semester and department.
- Five departments, each with its head, student count and average CGPA.

### Users and audit log
- Create accounts, set roles and deactivate users. Passwords must meet a strength rule.
- The audit log records every change: who did it, when, and what the old and new values were. Failed sign-in attempts are recorded too.

### System status (administrators only)
- The live health of every part of the system, refreshed every 10 seconds.
- Which server answered the request (the system runs several copies of its server).
- A load-balancing test button that shows requests being shared between the servers.
- Links to the monitoring dashboards and the database browser.

### Comfort
- Light and dark themes.
- Works on phones and tablets.
- A search box in the top bar finds any student by name or enrollment number.

---

## How grades work

Marks out of 100 are turned into letter grades on the university scale (A, A-, B+, … F). The grade points are weighted by each course's credit hours to give:

- **SGPA:** the average for one term.
- **CGPA:** the average across all completed terms.

Courses still in progress are not counted until marks are entered. A CGPA below 2.00 puts a student on probation, and the dashboard counts these students.

---

## Security

- Passwords are stored as one-way hashes, never as plain text.
- After 5 wrong passwords, that username is locked for 15 minutes.
- Signing out ends the session on the server, not just in the browser.
- Every change is recorded in the audit log.
- The database cannot be reached from outside the system. Only the website port (8080) is open.

---

## How it runs

Registra runs as 10 Docker containers that start together:

| Part | Job |
|---|---|
| Nginx | Serves the website and shares requests between the API servers |
| API × 2 | The application logic. Two copies, so one can fail without downtime |
| PostgreSQL | Stores all records |
| Redis | Speeds up the dashboard and remembers signed-out sessions |
| Prometheus and Grafana | Collect and show performance graphs |
| Exporters and Adminer | Feed metrics to Prometheus, and let administrators browse the database |

Data is kept in Docker volumes, so nothing is lost when containers restart. The technical details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Technologies used

| Area | Technology |
|---|---|
| Containers | Docker, Docker Compose |
| Web server, reverse proxy, load balancer | Nginx 1.30 |
| Website | HTML, CSS and JavaScript (no framework) |
| Application server (API) | Node.js 24 with Express 5 |
| Database | PostgreSQL 17 |
| Cache and sessions | Redis 7.4 |
| Monitoring | Prometheus 3, Grafana 13, Nginx and PostgreSQL exporters |
| Database browser | Adminer |
| Security | bcrypt password hashing, JSON Web Token sessions, Docker secrets |
| Testing | Node.js test runner, end-to-end tests in a container |

---

## Try it

1. Start Docker Desktop.
2. In PowerShell, in the project folder, run `.\scripts\manage.ps1 up`.
3. Open http://localhost:8080.
4. Sign in as `admin` / `Admin@2026`. The other starting accounts are `registrar` / `Registrar@2026` (staff) and `viewer` / `Viewer@2026` (viewer).

The system comes loaded with sample data (320 students, 80 courses and 5 departments), so every page has something to show. Change the starting passwords in `.env` before real use.
