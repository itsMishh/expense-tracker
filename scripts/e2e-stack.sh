#!/usr/bin/env bash
# Brings up the full local stack (Postgres + backend + nginx frontend) for the
# Playwright suite, and blocks until it actually serves traffic.
#
# Playwright starts this itself via the `webServer` block in playwright.config.ts,
# so `npm run test:e2e` is the only command anyone needs to type. Run it directly
# if you want the stack up without the tests.
#
# The one thing that can't be automated away in production — the JWT_SIGNING_KEY row,
# which is seeded by hand per environment precisely so key material never lands in git
# or in a config file — is generated fresh here with a CSPRNG and inserted straight into
# the container's database. It is written to no file and printed nowhere; a new one is
# minted whenever the volume is empty. This script is for the throwaway compose stack
# only, never a real deployment.
set -euo pipefail

cd "$(dirname "$0")/.."

COMPOSE="docker compose"
PSQL="$COMPOSE exec -T postgres psql -U mishamath -v ON_ERROR_STOP=1"

wait_for() {
  local description="$1" attempts="$2" cmd="$3"
  echo "waiting for ${description}..."
  for _ in $(seq 1 "$attempts"); do
    if eval "$cmd" >/dev/null 2>&1; then
      echo "  ${description}: ready"
      return 0
    fi
    sleep 2
  done
  echo "  ${description}: TIMED OUT after $((attempts * 2))s" >&2
  $COMPOSE logs --tail 60 >&2
  return 1
}

# A backend already listening on 8080 — typically one running from an IDE, since the
# compose backend publishes that same port — is used as-is. Starting the container
# anyway would just fail to bind, and the tests don't care which process serves them.
if curl -fsS --max-time 3 http://localhost:8080/health >/dev/null 2>&1; then
  echo "==> a backend is already answering on :8080, using it (skipping Postgres/backend containers)"
else

echo "==> starting Postgres"
$COMPOSE up -d --build postgres
wait_for "Postgres accepting connections" 30 "$COMPOSE exec -T postgres pg_isready -U mishamath"

# First boot of the backend is what runs Flyway and therefore what creates
# signing_secrets. On a fresh volume it then exits, because JwtService can't find a
# key — expected, and why the start below is not treated as fatal.
echo "==> starting backend (creates the schema; may exit if no signing key exists yet)"
$COMPOSE up -d --build backend
wait_for "signing_secrets table" 30 \
  "$PSQL -d customer_master -tAc \"SELECT to_regclass('public.signing_secrets') IS NOT NULL\" | grep -q t"

if [ "$($PSQL -d customer_master -tAc \
      "SELECT count(*) FROM signing_secrets WHERE secret_type = 'JWT_SIGNING_KEY' AND active" \
      | tr -d '[:space:]')" = "0" ]; then
  echo "==> seeding a freshly generated JWT signing key into the container database"
  if command -v openssl >/dev/null 2>&1; then
    key="$(openssl rand -base64 48)"
  else
    key="$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
  fi
  # Passed as a psql variable and quoted with :'key' so the value is never
  # interpolated into SQL text or echoed by the shell.
  #
  # The statement goes in on stdin, not via -c: psql does not expand :variables
  # in a -c string, so that form fails with a syntax error at the ':'. The
  # heredoc delimiter is quoted so the shell leaves :'key' for psql to expand.
  $PSQL -d customer_master -v key="$key" <<'SQL'
INSERT INTO signing_secrets (secret_type, key_version, secret_value, active)
VALUES ('JWT_SIGNING_KEY', 1, :'key', true)
SQL
  unset key
  echo "==> restarting backend now that a key exists"
  $COMPOSE up -d backend
else
  echo "==> signing key already present, leaving it alone"
fi

wait_for "backend /health" 45 "curl -fsS http://localhost:8080/health"

fi

# --no-deps: the backend is already up and verified by this point, and letting compose
# pull it in as a dependency would try to rebind :8080 on top of whatever is serving it.
echo "==> starting frontend"
$COMPOSE up -d --build --no-deps frontend
wait_for "frontend" 45 "curl -fsS http://localhost:5500/login.html"

echo "==> stack is up: frontend http://localhost:5500, backend http://localhost:8080"
