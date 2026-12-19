# Team and Work Division

**Course:** Virtual Systems and Services (VSS) Lab · BS-IT-8B
**Instructor:** Ms. Sidra Ayesha
**Project:** Docker-Based Web Application Deployment: Registra, a student information system
**Repository:** [github.com/aleem-aslam/Registra](https://github.com/aleem-aslam/Registra)

## Members

| Member | Enrollment no. | Area of ownership |
|---|---|---|
| Muhammad Aleem | 01-135231-055 | Container platform and deployment (project lead) |
| Mudassar Abbas | 01-135231-052 | Web application (frontend) |
| Malik Huzaifa Awais Abbas | 01-135231-046 | Backend API and database |
| Bilal Azhar | 01-135231-020 | Monitoring, testing and operations |

## Responsibilities

### Muhammad Aleem: container platform and deployment
- `docker-compose.yml`: 10 services, start-up order, health checks, resource limits
- Networks (`sis_frontend`, internal `sis_backend`), volumes and Docker secrets
- Container hardening: non-root users, read-only filesystems, dropped capabilities
- Nginx reverse proxy and load balancer, rate limiting, security headers, the `auth_request` admin gate (`frontend/nginx/`)
- Setup and management scripts (`scripts/`), scaling and failover

### Mudassar Abbas: web application
- Single-page app in HTML, CSS and JavaScript modules (`frontend/public/`)
- Dashboard with interactive charts (tooltips, table views), student list with search, filters and paging
- Student profile, forms with field-level validation, CSV import/export dialogs
- Role-aware interface (admin / staff / viewer), light and dark themes, mobile layout
- System status page (live container health, load-balancing test)

### Malik Huzaifa Awais Abbas: backend API and database
- REST API in Node.js / Express (`api/src/`): students, courses, departments, results, users, audit log
- PostgreSQL schema, migrations, grading functions and CGPA view (`api/src/db/`)
- Authentication: bcrypt, JWT session cookie, sign-out revocation, lockout after failed sign-ins
- Role-based authorization, input validation, CSV parsing with formula-injection protection
- Redis cache for the dashboard; multi-stage API `Dockerfile`

### Bilal Azhar: monitoring, testing and operations
- Prometheus scrape configuration with replica auto-discovery, alert rules (`monitoring/prometheus/`)
- Grafana provisioning and the 21-panel "Registra · Platform overview" dashboard (`monitoring/grafana/`)
- API metrics, Nginx and PostgreSQL exporters
- Unit tests (`api/test/`) and 24 end-to-end tests (`tests/smoke.mjs`)
- Backup and restore procedure; test report (`docs/TESTING.md`)

## Shared work
- Requirements and architecture design (week 1)
- Code review of each other's changes
- Documentation: README and architecture
- Final demonstration (see [DEMO-GUIDE.md](DEMO-GUIDE.md))
