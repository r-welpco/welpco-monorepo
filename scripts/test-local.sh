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
# One database per run, so two runs at once do not drop each other's copy.
TEST_DB="welpco_regress_$$"
# Volta's `node` is a launcher that starts the real one as a child: stopping it would leave the
# servers running. Put the real binary first, so the process we start is the process we stop.
PATH="$(dirname "$(node -p process.execPath)"):$PATH"
export PATH
BFF_PID=""
WEB_PID=""

fail() { echo "✗ $*" >&2; exit 1; }
port_in_use() { lsof -ti "tcp:$1" -sTCP:LISTEN >/dev/null 2>&1; }
# The usual port when it is free, otherwise the first free one from the fallback up:
# the suite then runs next to a `pnpm dev` that holds 3000 and 8081.
pick_port() {
  local port="$1"
  if port_in_use "$port"; then
    port="$2"
    while port_in_use "$port"; do port=$((port + 1)); done
  fi
  echo "$port"
}

cleanup() {
  if [ -n "$WEB_PID" ]; then kill "$WEB_PID" 2>/dev/null || true; wait "$WEB_PID" 2>/dev/null || true; fi
  if [ -n "$BFF_PID" ]; then kill "$BFF_PID" 2>/dev/null || true; wait "$BFF_PID" 2>/dev/null || true; fi
  "$ROOT/scripts/scratch-db.sh" drop "$TEST_DB" >/dev/null 2>&1 || true
}

case "$MODE" in bff-e2e|web-e2e) ;; *) fail "usage: scripts/test-local.sh <bff-e2e|web-e2e> [args...]" ;; esac

trap cleanup EXIT

# Works next to a running `pnpm dev`: see scripts/scratch-db.sh.
"$ROOT/scripts/scratch-db.sh" create "$TEST_DB"

# Explicit values win over apps/bff/.env.local, so nothing here can reach a hosted database.
export DB_HOST=localhost DB_PORT=5432 DB_DATABASE="$TEST_DB" DB_SSL=false
# The user too: apps/bff/.env.local may hold the credentials of a hosted database.
DB_USERNAME="$(docker exec welpco-postgres printenv POSTGRES_USER)"
DB_PASSWORD="$(docker exec welpco-postgres printenv POSTGRES_PASSWORD)"
export DB_USERNAME DB_PASSWORD
export TURNSTILE_SECRET_KEY=

if [ "$MODE" = "bff-e2e" ]; then
  cd "$ROOT/apps/bff"
  NODE_OPTIONS=--experimental-vm-modules node_modules/.bin/jest \
    --config ./test/jest-e2e.json --runInBand --forceExit "$@"
  exit $?
fi

BFF_PORT="$(pick_port 3000 3100)"
WEB_PORT="$(pick_port 8081 8181)"
API_URL="http://localhost:$BFF_PORT"
WEB_URL="http://localhost:$WEB_PORT"

echo "→ Building the backend"
cd "$ROOT"
pnpm exec turbo run build --filter=@welpco/bff >/dev/null

echo "→ Starting the backend on $TEST_DB ($API_URL)"
cd "$ROOT/apps/bff"
PORT="$BFF_PORT" FRONTEND_URL="$WEB_URL" DISABLE_RATE_LIMIT=true node dist/main.js >"$ROOT/apps/bff/.test-local-bff.log" 2>&1 &
BFF_PID=$!
for _ in $(seq 1 60); do
  curl -sf -m 2 $API_URL/api/health >/dev/null 2>&1 && break
  kill -0 "$BFF_PID" 2>/dev/null || fail "Backend exited. See apps/bff/.test-local-bff.log"
  sleep 1
done
curl -sf -m 2 $API_URL/api/health >/dev/null || fail "Backend did not become healthy. See apps/bff/.test-local-bff.log"

cd "$ROOT/apps/web"
# Use the project-local browsers when they are installed; otherwise Playwright's default cache.
# The path must be absolute: Playwright resolves a relative one against pnpm's INIT_CWD.
if [ -d "$ROOT/apps/web/.playwright-browsers" ]; then
  export PLAYWRIGHT_BROWSERS_PATH="$ROOT/apps/web/.playwright-browsers"
fi
# NEXT_PUBLIC_* values are fixed at build time, so the build gets the test settings.
export NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_UI_V2=opt-in
# Types are checked by `pnpm check`; the build here skips the second pass.
export WELPCO_SKIP_BUILD_TYPECHECK=1
# Where the web app, its server side and the tests find the backend and each other.
export NEXT_PUBLIC_API_URL="$API_URL" INTERNAL_API_URL="$API_URL" AUTH_INTERNAL_API_URL="$API_URL" \
  BFF_INTERNAL_URL="$API_URL" PLAYWRIGHT_TEST_BASE_URL="$WEB_URL"

# A built app, not `next dev`: the dev server compiles each page on first visit, which
# pegs the CPU and makes parallel tests time out. Playwright reuses the server it finds.
echo "→ Building the web app"
node_modules/.bin/next build >"$ROOT/apps/web/.test-local-web.log" 2>&1 \
  || fail "Web build failed. See apps/web/.test-local-web.log"

echo "→ Starting the web app ($WEB_URL)"
# A production server refuses the development sign-in secret; this one lives for the run only.
NEXTAUTH_SECRET="$(openssl rand -hex 32)" AUTH_TRUST_HOST=true NEXTAUTH_URL="$WEB_URL" AUTH_URL="$WEB_URL" \
  node_modules/.bin/next start -p "$WEB_PORT" >>"$ROOT/apps/web/.test-local-web.log" 2>&1 &
WEB_PID=$!
for _ in $(seq 1 60); do
  curl -sf -m 2 -o /dev/null $WEB_URL/ && break
  kill -0 "$WEB_PID" 2>/dev/null || fail "Web app exited. See apps/web/.test-local-web.log"
  sleep 1
done
curl -sf -m 2 -o /dev/null $WEB_URL/ || fail "Web app did not start. See apps/web/.test-local-web.log"

node_modules/.bin/playwright test --reporter=line "$@"
