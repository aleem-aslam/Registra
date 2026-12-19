# Testing and Verification

Testing has four layers, and all of them run against the real containers:

| Layer | Tool | Where it runs | Count |
|---|---|---|---|
| Unit tests | `node --test` | Inside the API image build (`test` stage). A failing test stops the image from being built | 18 |
| End-to-end tests | `tests/smoke.mjs` | A throwaway `node:24-alpine` container on the `sis_frontend` network | 24 |
| Browser tests | Headless Chrome (Puppeteer) | Host → `http://localhost:8080` | Every page, 3 roles, desktop, mobile, light and dark |
| Operations tests | `scripts/manage.ps1` | Host | scale, failover, backup, restore |

Run the automated tests with:

```powershell
.\scripts\manage.ps1 test
```

## 1. Proposal test cases

| # | Test case | Expected result | Procedure | Actual result | Status |
|---|---|---|---|---|---|
| 1 | Docker image creation | Image builds successfully | `docker compose build` | `sis/proxy:2.0.0` (90.4 MB) and `sis/api:2.0.0` (260 MB) built; 18/18 unit tests passed inside the build | Pass |
| 2 | Container execution | Starts without errors | `docker compose up -d` | 10 services started; `migrate` exited 0 after loading 320 students and 3,080 results | Pass |
| 3 | Website accessibility | Opens on `localhost:8080` | Browser + host check | HTTP 200; sign-in page renders | Pass |
| 4 | Nginx operation | Serves the website correctly | Smoke tests 1–4 | Page, CSS/JS/icon, security headers and `/healthz` all correct | Pass |
| 5 | Website functionality | Content and interactive features work | Smoke tests 5–24 + browser tests | All passed (details below) | Pass |
| 6 | Container status | Shown as running | `docker compose ps` | Every service `Up`; all with health checks `(healthy)` | Pass |
| 7 | Container restart | Accessible again after restart | `docker compose stop proxy` / `start proxy`; `manage.ps1 failover` | Site back within seconds; 60/60 requests succeeded while an API replica was stopped | Pass |
| 8 | Container logs | Logs are displayed | `docker compose logs proxy api` | JSON access log (Nginx) and structured application log (API) shown | Pass |

## 2. Unit tests (18/18 passed)

| Module | Tests |
|---|---|
| Grades (`grades.js`) | marks → letter grade at every boundary · invalid marks → no grade · GPA weighted by credit hours, ungraded courses ignored · GPA empty when nothing is graded · academic standing labels · terms sorted chronologically |
| CSV (`csv.js`) | quoting of commas, quotes and newlines · spreadsheet-formula neutralisation · round trip keeps values · CRLF/LF/blank lines with line numbers · unclosed quote rejected · headers lower-cased and cells trimmed |
| Validation (`validate.js`) | valid input cleaned and converted · one message per invalid field · required fields and future dates rejected · ids must be positive integers · paging clamped · `%` and `_` escaped in search |

## 3. End-to-end tests (24/24 passed)

| # | Test | Result |
|---|---|---|
| 1 | Web app is served by Nginx | HTTP 200 |
| 2 | Security headers are present | CSP, X-Frame-Options, nosniff, Referrer-Policy; version hidden |
| 3 | Static assets load (CSS, JS, icon) | 3 assets OK |
| 4 | Nginx health endpoint | OK |
| 5 | API rejects requests without a session | 401 |
| 6 | Wrong password is rejected | 401 |
| 7 | Administrator can sign in (HttpOnly session cookie) | OK |
| 8 | Viewer can sign in | OK |
| 9 | Viewer cannot create students | 403 |
| 10 | Viewer cannot open admin tools or system status | 403 for both |
| 11 | Anonymous users are redirected from admin tools to sign-in | 302 |
| 12 | Dashboard returns statistics from PostgreSQL | 320 students, average CGPA 2.71 |
| 13 | Redis caches the dashboard | second request `X-Cache: HIT` |
| 14 | Students list supports search, filters and paging | OK |
| 15 | Invalid student data is rejected with field errors | 422 |
| 16 | Create, read, update and delete a student | create → duplicate check → read → update → grade → delete |
| 17 | CSV export downloads student records | OK |
| 18 | Changes are recorded in the audit log | OK |
| 19 | Requests are load balanced across API replicas | 30 requests split 15 / 15 |
| 20 | All services report healthy | PostgreSQL 17.12, Redis 7.4.12, Grafana 13.4.0 |
| 21 | Prometheus scrapes every target | 5 of 5 targets up |
| 22 | Grafana is reachable for administrators | dashboard "Registra · Platform overview" provisioned |
| 23 | Sign-out revokes the session token | old token rejected |
| 24 | Nginx rate-limits repeated sign-in attempts | 9 of 12 rapid attempts blocked (429) |

## 4. Browser tests

The headless-Chrome run covered:

| Area | Checked | Result |
|---|---|---|
| Sign-in | Wrong password shows an error; correct password opens the dashboard; page shows no demo accounts, version or technology names | Pass |
| Dashboard | 6 KPIs, the grade-distribution lead chart, 2 side charts, 2 ranked lists and the semester chart render; tooltip on hover ("Grade B+: 398"); table view of the grade chart (11 rows) | Pass |
| Students | Search "Ayesha" → 6 rows; sort by CGPA ascending; filter department + semester 8 → 13 rows | Pass |
| Add student | Empty form shows 5 field errors; valid form creates the student and opens the profile | Pass |
| Student profile | Register a course and enter marks → CGPA recalculates (3.33); delete returns to the list | Pass |
| CSV import | Bad row reports every problem: unknown department, enrollment format, email, semester range, date | Pass |
| System status | All services healthy; load-balancing test: 50/50 requests across 2 containers | Pass |
| Admin tools | Grafana dashboard and Prometheus open for admin (200); Adminer login page opens | Pass |
| Roles | Staff: no admin menu, no delete. Viewer: no add, import or edit buttons; `/users` and `/system` show "Access denied"; no System status link or container footer; Grafana returns 403 | Pass |
| Layout | Mobile (390 px) dashboard and students; sidebar opens and closes; dark theme on every page | Pass |
| Sign-out | Returns to the sign-in page | Pass |

The only browser console errors were the expected ones:

- 401 from the deliberate wrong-password test
- 422 from the deliberate invalid forms
- 403 from the viewer opening Grafana
- Adminer's own 403 status on its login page

## 5. Operations tests

| Test | Command | Result |
|---|---|---|
| Scale out | `manage.ps1 scale 3` | Third replica joined; 30 requests split 10 / 10 / 10 with no restart of Nginx |
| Failover | `manage.ps1 failover` | One replica stopped mid-traffic: **60 succeeded, 0 failed**; replica restarted and became healthy |
| Scale in | `manage.ps1 scale 2` | Extra replica removed cleanly |
| Backup | `manage.ps1 backup` | `backups\sis-20261214-220130.dump` (70.5 KB) |
| Restore | `pg_restore --clean` from that dump | 320 students before and after; app stayed ready (HTTP 200) |
| Persistence | `docker compose down` then `up` | Data survives in the `pgdata` volume |

## 6. Issues found and fixed during testing

| Issue | Cause | Fix |
|---|---|---|
| Container health check failed on first build | `localhost` resolved to IPv6 inside the container | Health checks use `127.0.0.1`; Nginx listens on IPv4 and IPv6 |
| CSV import showed only the first error of a bad row | Department check stopped validation early | Every field error in a row is now reported together |
| Term tables on the student profile had different column widths | Automatic table layout per term | Fixed column widths shared by every term |
| Grafana "5xx error rate" showed "No data" when there were no errors | No 5xx series exists until the first error | Query falls back to 0 |
| Failed sign-ins showed the attempted username as the actor | Audit actor taken from the request body | Actor is now the signed-in user, or "anonymous" |
| Restore cleared revoked sessions | `FLUSHDB` emptied all of Redis | Restore deletes only `cache:*` keys |
| Running the tests twice in a row failed with 429 | The previous run's rate-limit test used up Nginx's 10 sign-ins per minute | The test sign-in helper waits and retries on 429 |
| Prometheus test could fail right after `up` | New replicas need one DNS refresh and one scrape (about 30 s) before reporting "up" | The test polls for up to 45 s |
| Example enrollment number on the site was a team member's real number | Placeholder copied from the proposal | Replaced with a neutral example (`01-134229-001`) |

## Environment

Windows 11 Pro · Docker Desktop with the WSL 2 engine (kernel 6.18) · Docker Compose v2 · Chrome (headless) · Node.js 24 in containers · test date 14 Dec 2026.
