#!/usr/bin/env bash
# Runs backend end-to-end tests or the web Playwright suite against a throwaway
# copy of the local dev database, then drops the copy.
#
#   scripts/test-local.sh bff-e2e [jest args...]
#   scripts/test-local.sh web-e2e [playwright args...]
#
# Only ever talks to the docker Postgres on localhost. The dev database is read
# (copied), never written.
set -euo pipefail

MODE="${1:-}"
shift || true

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTAINER="welpco-postgres"
SOURCE_DB="welpco_dev"
TEST_DB="welpco_regress"
BFF_PID=""

fail() { echo "✗ $*" >&2; exit 1; }
psql_admin() { docker exec "$CONTAINER" psql -U welpco -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
port_in_use() { lsof -ti "tcp:$1" -sTCP:LISTEN >/dev/null 2>&1; }

cleanup() {
  if [ -n "$BFF_PID" ]; then kill "$BFF_PID" 2>/dev/null || true; wait "$BFF_PID" 2>/dev/null || true; fi
  psql_admin -c "DROP DATABASE IF EXISTS $TEST_DB WITH (FORCE);" >/dev/null 2>&1 || true
}

case "$MODE" in bff-e2e|web-e2e) ;; *) fail "usage: scripts/test-local.sh <bff-e2e|web-e2e> [args...]" ;; esac

docker ps --format '{{.Names}}' | grep -qx "$CONTAINER" || fail "$CONTAINER is not running. Start it with: pnpm dev:docker"

trap cleanup EXIT

echo "→ Copying $SOURCE_DB to $TEST_DB"
psql_admin -c "DROP DATABASE IF EXISTS $TEST_DB WITH (FORCE);" >/dev/null 2>&1
# A template copy is exact (extensions included) but needs $SOURCE_DB to have no open connections.
psql_admin -c "CREATE DATABASE $TEST_DB TEMPLATE $SOURCE_DB;" 2>/dev/null \
  || fail "Could not copy $SOURCE_DB: something is connected to it. Stop the running backend (pnpm dev) and retry."

# Explicit values win over apps/bff/.env.local, so nothing here can reach a hosted database.
export DB_HOST=localhost DB_PORT=5432 DB_DATABASE="$TEST_DB" DB_SSL=false
export TURNSTILE_SECRET_KEY=

if [ "$MODE" = "bff-e2e" ]; then
  cd "$ROOT/apps/bff"
  NODE_OPTIONS=--experimental-vm-modules node_modules/.bin/jest \
    --config ./test/jest-e2e.json --runInBand --forceExit "$@"
  exit $?
fi

port_in_use 3000 && fail "Port 3000 is in use. Stop the running backend first."
port_in_use 8081 && fail "Port 8081 is in use. Stop the running web app first."

echo "→ Building the backend"
cd "$ROOT"
pnpm --filter @welpco/bff build >/dev/null

echo "→ Starting the backend on $TEST_DB"
cd "$ROOT/apps/bff"
PORT=3000 DISABLE_RATE_LIMIT=true node dist/main.js >"$ROOT/apps/bff/.test-local-bff.log" 2>&1 &
BFF_PID=$!
for _ in $(seq 1 60); do
  curl -sf -m 2 http://localhost:3000/api/health >/dev/null 2>&1 && break
  kill -0 "$BFF_PID" 2>/dev/null || fail "Backend exited. See apps/bff/.test-local-bff.log"
  sleep 1
done
curl -sf -m 2 http://localhost:3000/api/health >/dev/null || fail "Backend did not become healthy. See apps/bff/.test-local-bff.log"

cd "$ROOT/apps/web"
# Use the project-local browsers when they are installed; otherwise Playwright's default cache.
# The path must be absolute: Playwright resolves a relative one against pnpm's INIT_CWD.
if [ -d "$ROOT/apps/web/.playwright-browsers" ]; then
  export PLAYWRIGHT_BROWSERS_PATH="$ROOT/apps/web/.playwright-browsers"
fi
NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_UI_V2=opt-in \
  node_modules/.bin/playwright test --reporter=line "$@"
