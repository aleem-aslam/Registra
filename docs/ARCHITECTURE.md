# Architecture

## 1. Overview

Registra, the student information system, runs as ten Docker Compose services in the Compose project `sis`. Only one container, the Nginx `proxy`, publishes a port to the host (`8080`). Every other service is reachable only from inside the Docker networks.

```mermaid
flowchart LR
    B[Web browser] -->|http://localhost:8080| P

    subgraph FE["sis_frontend network"]
        P["proxy<br/>Nginx 1.30<br/>web app · reverse proxy · load balancer"]
        G["grafana<br/>Grafana 13.4"]
        NX["nginx-exporter"]
    end

    subgraph BOTH["on both networks"]
        A1["api #1<br/>Node 24 · Express 5"]
        A2["api #2"]
        PR["prometheus<br/>Prometheus 3.17"]
        AD["adminer"]
    end

    subgraph BE["sis_backend network (internal: no internet, no ports)"]
        DB[("db<br/>PostgreSQL 17.12")]
        R[("redis<br/>Redis 7.4")]
        M["migrate<br/>one-shot job"]
        PX["postgres-exporter"]
    end

    P -->|/api/ round-robin| A1 & A2
    P -->|/grafana/| G
    P -->|/prometheus/| PR
    P -->|/adminer/| AD
    A1 & A2 --> DB & R
    M --> DB
    PR -.scrape.-> A1 & A2 & NX & PX
    NX -.stub_status.-> P
    PX -.-> DB
    G -.query.-> PR
    AD --> DB
```

## 2. Services

| Service | Built from / image | Networks | Limits | Hardening |
|---|---|---|---|---|
| `proxy` | `frontend/Dockerfile` (nginx-unprivileged 1.30-alpine) | frontend | 0.5 CPU, 128 MB | read-only root FS, non-root user, all capabilities dropped |
| `api` ×N | `api/Dockerfile` (node 24-alpine) | frontend + backend | 0.5 CPU, 256 MB each | read-only root FS, user `node`, secrets as files |
| `migrate` | `api/Dockerfile` | backend | — | read-only root FS, runs once, then exits 0 |
| `db` | `postgres:17.12-alpine` | backend | 1 CPU, 512 MB | password from Docker secret, volume `pgdata` |
| `redis` | `redis:7.4-alpine` | backend | 0.25 CPU, 96 MB | append-only persistence, volume `redisdata`, 64 MB maxmemory |
| `prometheus` | `prom/prometheus:v3.17.0` | frontend + backend | 0.5 CPU, 256 MB | volume `promdata`, 7-day retention |
| `grafana` | `grafana/grafana:13.4.0` | frontend | 0.5 CPU, 256 MB | admin password from secret, anonymous read-only viewer |
| `nginx-exporter` | `nginx/nginx-prometheus-exporter:1.5.4` | frontend | 0.1 CPU, 32 MB | read-only root FS |
| `postgres-exporter` | `prometheuscommunity/postgres-exporter:v0.21.1` | backend | 0.1 CPU, 64 MB | read-only root FS, password from secret |
| `adminer` | `adminer:6.3.2` | frontend + backend | 0.25 CPU, 64 MB | reachable only through the admin gate |

All services set `no-new-privileges` and rotate JSON logs (10 MB × 3 files). Long-running services restart `unless-stopped`; `migrate` never restarts.

### Start-up order

Compose `depends_on` conditions make the stack start in the right order every time:

```
db (healthy) ─┬─► migrate (completed successfully) ─► api (healthy) ─► proxy (healthy)
redis (healthy)┘
```

`migrate` takes a PostgreSQL advisory lock, so two copies running at once cannot apply the same migration twice. It loads the demo data only into an empty database.

## 3. Request flow

1. The browser requests `http://localhost:8080/`. Docker maps host port 8080 to the `proxy` container.
2. Nginx serves `index.html`, CSS and JavaScript directly from the image, gzip-compressed. Files are revalidated by ETag on every load (`304 Not Modified`), so a new image is picked up at once.
3. The web app calls `/api/...`. Nginx forwards the call to the `api` upstream. `resolve` re-reads Docker DNS, so new replicas join the rotation without a restart.
4. An API replica verifies the session cookie (a JWT in an HttpOnly, SameSite=Strict cookie). It checks Redis to make sure the session was not signed out, then queries PostgreSQL.
5. The response carries `X-Served-By: <container id>`, which the System status page uses to show load balancing.
6. If a replica fails or stops, `proxy_next_upstream` retries the request on another replica. The `failover` test checks this: 60 of 60 requests succeeded while a replica was stopped.

### The admin gate (`auth_request`)

Grafana, Prometheus and Adminer have no login of their own in this stack. Nginx protects them instead:

```
GET /grafana/  ─► Nginx subrequest /_auth/admin ─► API /api/auth/verify-admin
                   204 → proxy to Grafana
                   401 → redirect to the sign-in page (?next=/grafana/)
                   403 → "forbidden" (signed in, but not an administrator)
```

## 4. Data model

PostgreSQL schema (`api/src/db/migrations/001_initial_schema.sql`):

| Table | Purpose |
|---|---|
| `departments` | 5 departments (CS, SE, IT, EE, BBA) |
| `courses` | 80 courses: code, title, credit hours, semester, department |
| `students` | 320 students: enrollment no., contact details, department, semester, status |
| `enrollments` | 3,080 course registrations: term, marks, attendance |
| `users` | sign-in accounts: bcrypt hashes, role `admin` / `staff` / `viewer` |
| `audit_log` | every change: who, what, when, before/after values |

The database computes grades, so every API replica and report agrees:

- `grade_point(marks)` and `letter_grade(marks)` are SQL functions that use the university grading scale.
- The view `student_results` computes credits, CGPA and academic standing.

## 5. Security

| Layer | Control |
|---|---|
| Network | One published port. `sis_backend` is `internal: true`, so the database and cache have no internet access and cannot be reached from the host |
| Secrets | Database, JWT and Grafana passwords are Docker secrets (`/run/secrets/*`), never environment variables. Generated randomly by `setup` and git-ignored |
| Containers | Non-root users, read-only root filesystems with `tmpfs` for `/tmp`, `cap_drop: ALL`, `no-new-privileges`, CPU and memory limits |
| Nginx | Content-Security-Policy, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy. Server version hidden. Rate limits: API 30 req/s per IP, sign-in 10 req/min per IP |
| Sign-in | bcrypt hashes. 5 failures in 15 minutes lock that username from that address (Redis). Timing-safe check for unknown users. Every sign-in, failed or not, goes to the audit log |
| Sessions | JWT in an HttpOnly, SameSite=Strict cookie (8 h). Signing out revokes the token in Redis |
| Authorization | Role checks on every write route (viewer: read-only; staff: students and results; admin: everything). Infrastructure status and admin tools are administrator-only |
| Accounts | No self sign-up. Administrators create accounts and assign roles under Users & roles |
| Input | Schema validation on every request, parameterised SQL, and CSV formula-injection protection on export |

## 6. Scaling and high availability

```powershell
.\scripts\manage.ps1 scale 3    # docker compose up -d --scale api=3
```

- The API is stateless: sessions live in the cookie and in Redis, data lives in PostgreSQL. Any replica can answer any request.
- Nginx resolves `api` through Docker's DNS server (`127.0.0.11`) every 10 seconds, so new replicas join automatically.
- Prometheus finds replicas with `dns_sd_configs`, so the Grafana panels show one line per container.
- Health checks: `/health/live` (process up) and `/health/ready` (database reachable). Docker marks a replica unhealthy when it is not ready.
- Graceful shutdown: on `SIGTERM` a replica stops taking new connections, finishes requests in flight (up to 10 seconds), then closes its PostgreSQL and Redis connections.

## 7. Caching

The dashboard uses cache-aside in Redis with a 60-second TTL. Every write to students, courses or results clears the cache, so figures are never stale after a change. The `X-Cache: HIT|MISS` header and the `sis_cache_requests_total` metric show it working. If Redis is down, the API still answers from PostgreSQL.

## 8. Monitoring and alerting

| Source | Metrics |
|---|---|
| API replicas (`/metrics`) | `sis_http_requests_total`, `sis_http_request_duration_seconds`, `sis_auth_logins_total`, `sis_cache_requests_total`, `sis_db_pool_connections`, plus Node.js process metrics |
| nginx-exporter | Active, reading, writing and waiting connections; requests |
| postgres-exporter | Database up, size, transactions, connections |
| Prometheus | Its own health |

The provisioned Grafana dashboard **Registra · Platform overview** has 21 panels in 3 rows:

- **Service health:** replicas up, requests/s, p95 latency, 5xx rate, PostgreSQL, Nginx connections
- **API traffic:** requests by container and by status code, latency percentiles, busiest endpoints
- **Containers & data:** memory, CPU, event-loop lag, connection pool, cache hits, sign-ins, transactions/s, database size

Alert rules (`monitoring/prometheus/alerts.yml`):

| Alert | Fires when |
|---|---|
| `ApiReplicaDown` | A replica stops answering scrapes for 30 seconds |
| `NoApiReplicas` | No replica is up for 30 seconds |
| `HighErrorRate` | More than 5 % of requests return 5xx for 2 minutes |
| `SlowRequests` | p95 latency stays above 0.5 seconds for 5 minutes |
| `DatabaseDown` | postgres-exporter cannot reach PostgreSQL for 30 seconds |
| `RepeatedFailedLogins` | More than 10 failed or locked sign-ins in 5 minutes (possible password guessing) |

## 9. Logging

- **Nginx:** one JSON line per request: time, method, path, status, duration, upstream container and request id.
- **API:** structured JSON logs with the same `X-Request-Id`, so one request can be traced from proxy to API.
- `docker compose logs -f proxy api` follows both. Logs rotate at 10 MB × 3 files per container.

## 10. Backup and restore

```powershell
.\scripts\manage.ps1 backup                         # pg_dump --format=custom → backups\sis-<timestamp>.dump
.\scripts\manage.ps1 restore backups\sis-<...>.dump # pg_restore --clean, then clear cached results
```

Restore clears only the `cache:*` keys in Redis. Revoked sessions and sign-in lockouts stay in force.
