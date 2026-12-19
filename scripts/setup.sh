#!/bin/sh
# One-time setup: creates .env and random Docker secrets if they do not exist.
# Usage:  sh scripts/setup.sh
set -eu
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
else
  echo ".env already exists (kept)"
fi

mkdir -p secrets
gen() { LC_ALL=C tr -dc 'A-HJ-NP-Za-km-z2-9' </dev/urandom | head -c "$1"; }
for entry in db_password.txt:32 jwt_secret.txt:64 grafana_admin_password.txt:20; do
  name=${entry%%:*}
  len=${entry##*:}
  if [ -f "secrets/$name" ]; then
    echo "secrets/$name already exists (kept)"
  else
    gen "$len" > "secrets/$name"
    chmod 644 "secrets/$name"
    echo "Generated secrets/$name"
  fi
done

echo
echo "Setup complete. Start the platform with:"
echo "  docker compose up -d --build"
