# Docker secrets

This folder holds the passwords that Docker Compose mounts into containers as
files under `/run/secrets/`. They never appear in `docker-compose.yml`, in
environment variables or in `docker inspect` output.

| File | Used by |
|------|---------|
| `db_password.txt` | PostgreSQL, API, migration job, postgres-exporter |
| `jwt_secret.txt` | API (signs session tokens) |
| `grafana_admin_password.txt` | Grafana `admin` account |

Generate them with `scripts/setup.ps1` (Windows) or `scripts/setup.sh` (Linux/macOS).
The `.txt` files are excluded from Git by `.gitignore`.
