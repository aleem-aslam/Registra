<img src="frontend/public/assets/img/favicon.svg" width="56" alt="Registra logo">

# Registra: Docker-Based Web Application Deployment

**Registra** is a student information system for a university registrar's office. Plain-language overview: [SYSTEM-OVERVIEW.md](SYSTEM-OVERVIEW.md)

**Source code:** [github.com/aleem-aslam/Registra](https://github.com/aleem-aslam/Registra)

A complete student records platform (students, courses, departments, results, CGPA, users and audit trail) deployed as a **multi-container Docker Compose stack**. Nginx serves the web app and load-balances a replicated Node.js API. PostgreSQL, Redis, Prometheus and Grafana run alongside, and the whole platform starts with one command.

The stack is built to production habits:

- Pinned images and multi-stage builds
- Health checks on every service
- Docker secrets, read-only root filesystems and dropped Linux capabilities
- A private backend network, plus monitoring and alerting

```
Browser ──► :8080  Nginx (static web app · reverse proxy · load balancer · rate limits)
                     ├──► API replica 1 ┐
                     ├──► API replica 2 ├──► PostgreSQL 17  (persistent volume)
                     │        …         ┘──► Redis 7        (cache · session revocation)
                     ├──► /grafana/     Grafana 13    ◄── Prometheus 3 ◄── exporters
                     ├──► /prometheus/  Prometheus         (admin only, via auth_request)
                     └──► /adminer/     Adminer
```

---

## Quick start (Windows)

Requirements: Docker Desktop (with Compose v2) and about 2 GB of free disk.

```powershell
.\scripts\manage.ps1 up        # first run: creates .env + secrets, builds, starts, waits for health
```

Open **http://localhost:8080** and sign in:

| Username    | Password         | Role                                                   |
|-------------|------------------|--------------------------------------------------------|
| `admin`     | `Admin@2026`     | Administrator: everything, plus users, audit log and Grafana/Prometheus/Adminer |
| `registrar` | `Registrar@2026` | Staff: add and edit students, register courses, record marks |
| `viewer`    | `Viewer@2026`    | Viewer: read-only                                      |

These starting passwords are set in `.env`. Change them there before any real use. There is no public sign-up: an administrator creates every other account under **Users & roles**.

Linux / macOS: `./scripts/setup.sh && docker compose up -d --build`

The first build downloads about 1 GB of base images. Later starts take about 20 seconds.

---

## What is inside

### The application
- **Dashboard:** KPIs, charts of students by department, semester and admission year, grade distribution, average CGPA per department, enrollment status, top performers and recent activity. Every chart has a hover tooltip and a table view.
- **Students:**
  - Search, filters (department, semester, status, academic standing), sorting and paging
  - Add, edit and delete with field-level validation
  - CSV import with a row-by-row error report, and CSV export
- **Student profile:** personal details, CGPA, credits, attendance, an SGPA-by-term chart and the full academic record grouped by term. Course registration and marks entry update the grades automatically.
- **Courses and departments:** catalogue management.
- **Users and roles:** admin, staff and viewer accounts with a password policy.
- **Audit log:** who changed what, including field-level before/after values and failed sign-ins.
- **System status (administrators only):**
  - Live health of every container, and which API replica served the page
  - A load-balancing test button
  - Links to the admin tools
- Light and dark themes, plus a responsive layout for phones and tablets.

### The platform

| Service             | Image                                          | Role |
|---------------------|------------------------------------------------|------|
| `proxy`             | `sis/proxy` (built from `nginxinc/nginx-unprivileged:1.30-alpine`) | Serves the web app, reverse proxy, load balancer, rate limiting, security headers, admin gate. **The only published port (8080).** |
| `api` × 2           | `sis/api` (built from `node:24-alpine`)        | REST API (Express 5). Stateless, so it scales horizontally |
| `migrate`           | `sis/api`                                      | One-shot job: database migrations + demo data, then exits |
| `db`                | `postgres:17.12-alpine`                        | Database (volume `pgdata`) |
| `redis`             | `redis:7.4-alpine`                             | Dashboard cache, session revocation, login lockout (volume `redisdata`) |
| `prometheus`        | `prom/prometheus:v3.17.0`                      | Metrics, auto-discovers API replicas through Docker DNS, alert rules |
| `grafana`           | `grafana/grafana:13.4.0`                       | Provisioned dashboard "Registra · Platform overview" (21 panels) |
| `nginx-exporter`    | `nginx/nginx-prometheus-exporter:1.5.4`        | Nginx connection metrics |
| `postgres-exporter` | `prometheuscommunity/postgres-exporter:v0.21.1`| PostgreSQL metrics |
| `adminer`           | `adminer:6.3.2`                                | Database browser (admin only) |

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## Managing the stack

All commands are in `scripts/manage.ps1`:

| Command                                   | What it does |
|-------------------------------------------|--------------|
| `.\scripts\manage.ps1 up`                 | Build images, start everything, wait until healthy |
| `.\scripts\manage.ps1 status`             | Containers, health, ports, CPU and memory |
| `.\scripts\manage.ps1 logs [service]`     | Follow logs (all services or one) |
| `.\scripts\manage.ps1 scale 3`            | Run 3 API replicas. Nginx and Prometheus pick them up automatically |
| `.\scripts\manage.ps1 failover`           | Stop one API replica while sending traffic, and show that no request fails |
| `.\scripts\manage.ps1 test`               | Unit tests + 24 end-to-end tests + host check |
| `.\scripts\manage.ps1 backup`             | `pg_dump` to `backups\sis-<timestamp>.dump` |
| `.\scripts\manage.ps1 restore <file>`     | Restore a backup (asks for confirmation) |
| `.\scripts\manage.ps1 demo`               | Guided walkthrough of every Docker operation in the proposal |
| `.\scripts\manage.ps1 down`               | Stop and remove containers (data volumes are kept) |
| `.\scripts\manage.ps1 reset`              | Remove containers **and** data volumes (asks for confirmation). Run `up` afterwards for fresh demo data |

The same operations as plain Docker commands:

```powershell
docker compose build                     # build images from the Dockerfiles
docker images "sis/*"                    # list the project images
docker compose up -d                     # run the containers (port 8080 -> proxy:8080)
docker compose ps                        # running containers and health
docker compose logs -f proxy api         # container logs
docker compose stop proxy                # stop a container
docker compose start proxy               # start it again
docker compose restart api               # restart
docker compose rm -sf adminer            # remove a container
docker compose up -d --scale api=3       # scale the API
docker compose down                      # remove the stack (volumes kept)
```

---

## Proposal test cases

Every test case from the project proposal, with how it is verified. Full results: [docs/TESTING.md](docs/TESTING.md)

| # | Test case             | Expected result                                   | How it is verified | Result |
|---|-----------------------|---------------------------------------------------|--------------------|--------|
| 1 | Docker image creation | Image builds successfully                         | `docker compose build`: `sis/proxy` (90 MB) and `sis/api` (260 MB); unit tests run inside the build | Pass |
| 2 | Container execution   | Container starts without errors                   | `docker compose up -d`: all 10 services start; `migrate` exits 0 | Pass |
| 3 | Website accessibility | Opens through `localhost:8080`                    | Host check in `manage.ps1 test` (HTTP 200) | Pass |
| 4 | Nginx operation       | Nginx serves the website correctly                | Smoke tests: page, assets, security headers, `/healthz` | Pass |
| 5 | Website functionality | Content and interactive features work             | 24 end-to-end API tests + headless-browser walkthrough of every page | Pass |
| 6 | Container status      | Docker shows the container running                | `docker compose ps`: every service `Up (healthy)` | Pass |
| 7 | Container restart     | Website accessible again after restart            | `stop`/`start proxy` in the demo; `failover`: 60/60 requests succeeded while a replica was stopped | Pass |
| 8 | Container logs        | Docker shows the container's logs                 | `docker compose logs proxy api`: JSON access and application logs | Pass |

---

## Project layout

```
.
├── docker-compose.yml          # the whole platform: services, networks, volumes, secrets
├── .env.example                # settings (copied to .env by setup)
├── frontend/
│   ├── Dockerfile              # Nginx image with the web app baked in
│   ├── nginx/                  # server config: proxy, load balancing, rate limits, headers
│   └── public/                 # the web app (HTML, CSS, JavaScript modules)
├── api/
│   ├── Dockerfile              # multi-stage: deps -> test -> runtime
│   ├── src/                    # Express API, auth, cache, metrics, routes
│   │   └── db/                 # migrations + demo data seed
│   └── test/                   # unit tests (node --test)
├── monitoring/
│   ├── prometheus/             # scrape config + alert rules
│   └── grafana/                # provisioned datasource + dashboard
├── tests/smoke.mjs             # end-to-end tests, run from a container on the stack network
├── scripts/                    # setup + manage scripts
├── secrets/                    # generated passwords (git-ignored)
└── docs/                       # architecture, testing, demo guide, team
```

## Documentation

- [Registra-Project-Report.pdf](Registra-Project-Report.pdf): full project report ([Word version](docs/Registra-Project-Report.docx))
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): containers, networks, request flow, security, scaling and monitoring
- [docs/TESTING.md](docs/TESTING.md): test strategy and recorded results
- [docs/DEMO-GUIDE.md](docs/DEMO-GUIDE.md): presentation script
- [docs/TEAM.md](docs/TEAM.md): team and work division

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `docker` is not recognized | Start Docker Desktop and open a new terminal. `manage.ps1` also adds Docker's folder to `PATH` itself |
| Port 8080 already in use | Set `HTTP_PORT=8090` in `.env`, then `.\scripts\manage.ps1 up` |
| Sign-in says "Too many failed attempts" | 5 wrong passwords lock that username from your address for 15 minutes. Wait, or clear the lockouts: `docker compose exec redis sh -c "redis-cli --scan --pattern 'login:failed:*' \| xargs -r redis-cli DEL"` |
| Want the original demo data back | `.\scripts\manage.ps1 reset`, then `.\scripts\manage.ps1 up` |
