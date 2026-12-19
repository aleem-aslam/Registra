# Demonstration Guide

A 20-minute presentation in 5 parts. Each member presents their own area. Commands are for PowerShell in the project folder.

## Before the demo (10 minutes earlier)

1. Start Docker Desktop and wait until it says "Engine running".
2. Run `.\scripts\manage.ps1 up` and wait for "All services are healthy".
3. Run `.\scripts\manage.ps1 test` and confirm `24 passed, 0 failed`.
4. Open these browser tabs:
   - http://localhost:8080 (signed out)
   - http://localhost:8080/grafana/ (sign in as `admin` first)
5. Open the project in VS Code with `docker-compose.yml` visible.
6. If anything was changed during rehearsal, reset the demo data: `.\scripts\manage.ps1 reset` (type YES), then `.\scripts\manage.ps1 up`.

---

## Part 1: Introduction and architecture (Muhammad Aleem, 3 min)

**Say:** the problem from the proposal: "works on my machine", manual installs, version conflicts. Docker packages each component with its environment.

**Show:** the architecture diagram in `docs/ARCHITECTURE.md`. Point out:
- 10 containers, but only **one published port: 8080**
- The database and cache sit on an **internal network** with no internet access and no host access
- Everything is defined in one file, `docker-compose.yml`

## Part 2: Building and running with Docker (Muhammad Aleem, 4 min)

Run each command and explain the output. These are the proposal's container-management operations.

```powershell
docker compose build                 # 1. build images from the Dockerfiles
docker images "sis/*"                # 2. view the created images
docker compose up -d                 # 3. run the containers (port mapping 8080)
docker compose ps                    # 4. container status: every service Up (healthy)
docker compose logs --tail 5 proxy   # 5. container logs (JSON access log)
docker compose stop proxy            # 6. stop: refresh the browser and the site is down
docker compose start proxy           # 7. restart: refresh and the site is back
docker compose rm -sf adminer        # 8. remove a container
docker compose up -d adminer         #    and recreate it
```

**Show** `frontend/Dockerfile`: the official Nginx base image, website files copied in, a health check. Then `api/Dockerfile`: a multi-stage build where the unit tests run during the build, so a broken build never becomes an image.

Shortcut: `.\scripts\manage.ps1 demo` runs the same steps with a pause between each.

## Part 3: The web application (Mudassar Abbas, 5 min)

1. Sign in as `viewer` / `Viewer@2026`. There are no Add, Edit or Delete buttons. Opening **Users & roles** says "Access denied". Sign out.
2. Sign in as `admin` / `Admin@2026`. On the **Dashboard**, hover a bar to see its tooltip, then click **Table** for the same data as a table.
3. **Students:**
   - Search a name.
   - Filter by department and semester.
   - Sort by CGPA.
   - **Export CSV**.
4. **Add student:** submit the empty form to show the field errors, then fill it in and save. The new profile opens.
5. On the profile, use **Register course**, enter marks, and watch the CGPA update.
6. **Import CSV:** download the template, add one row with mistakes, and import it. Every mistake is listed by line.
7. Toggle dark mode, then shrink the window to show the mobile layout.

## Part 4: Backend, database and security (Malik Huzaifa Awais Abbas, 4 min)

1. **Audit log:** shows the student just created, with before and after values, and failed sign-ins.
2. Sign out, then try to sign in as `intruder` with any password 6 times. After 5 failures the 6th says "Too many failed attempts": that username is locked for 15 minutes (Redis). Mention that Nginx also rate-limits sign-in to 10 per minute per address. Sign back in as `admin`. Never use `admin` for this step, or you lock yourself out for the rest of the demo.
3. Show `api/src/db/migrations/001_initial_schema.sql`. Grades and CGPA are computed in the database (`grade_point()`, `student_results` view), so every replica returns the same answer.
4. Show the secrets. They are files, not environment variables:
   ```powershell
   docker compose exec api ls -l /run/secrets
   ```
5. Explain the session: an HttpOnly cookie that JavaScript cannot read, and signing out revokes it in Redis.

## Part 5: Scaling, monitoring and testing (Bilal Azhar, 4 min)

1. **System status** page: every service is healthy and shows which API container served the page. Click **Run test**: 50 requests are split across 2 containers.
2. Scale out live:
   ```powershell
   .\scripts\manage.ps1 scale 3
   ```
   Wait about 15 seconds, then click **Run test** again: 3 containers share the requests.
3. Failover:
   ```powershell
   .\scripts\manage.ps1 failover
   ```
   A replica is stopped while traffic runs, and the result is `60 succeeded, 0 failed`.
4. **Grafana** (System status → Grafana): requests per container, latency, memory, database. The traffic from steps 2 and 3 is visible.
5. Tests:
   ```powershell
   .\scripts\manage.ps1 test
   ```
   18 unit tests and 24 end-to-end tests. Then open `docs/TESTING.md` to show the 8 proposal test cases, all passed.
6. Backup:
   ```powershell
   .\scripts\manage.ps1 backup
   ```

Finish with `.\scripts\manage.ps1 scale 2`.

---

## Likely questions

| Question | Answer |
|---|---|
| Why not one container, as in the proposal? | The proposal's single Nginx container is still the `proxy` service and still answers on port 8080. We added the API, database, cache and monitoring to make it a real system and to show networking, volumes, secrets, scaling and health checks |
| What happens to data when containers are removed? | It lives in named volumes. `docker compose down` then `up` keeps all 320 students. Only `down -v` deletes it |
| How does Nginx find new API containers? | Docker's internal DNS (`127.0.0.11`) returns every replica's IP for the name `api`. Nginx re-resolves every 10 seconds |
| Why is the backend network `internal`? | The database and cache can only be reached by the containers that need them, never from the host or the internet |
| How do you know the system is healthy? | Health checks in every container, the System status page, Grafana dashboards and Prometheus alert rules |
| What if an API container crashes? | Nginx retries the request on another replica, and Docker restarts the crashed one (`restart: unless-stopped`) |
