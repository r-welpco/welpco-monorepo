#!/usr/bin/env bash
# Runs the backend in watch mode against the hosted database named in apps/bff/.env.local
# (the Preview database), with Stripe test-mode webhooks forwarded to it.
#
#   scripts/dev-preview.sh [--yes]
#
# Start the web app separately (pnpm --filter @welpco/web dev). While this runs, the backend's
# scheduled jobs (deferred card holds, payouts, reminders) act on that database.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/apps/bff/.env.local"
PORT="${PORT:-3000}"
LISTEN_PID=""

fail() { echo "✗ $*" >&2; exit 1; }
env_value() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '"'"'"' '; }
cleanup() { if [ -n "$LISTEN_PID" ]; then kill "$LISTEN_PID" 2>/dev/null || true; fi; }
trap cleanup EXIT

[ -f "$ENV_FILE" ] || fail "apps/bff/.env.local not found."
command -v stripe >/dev/null || fail "The Stripe CLI is not installed (brew install stripe/stripe-cli/stripe)."
lsof -ti "tcp:$PORT" -sTCP:LISTEN >/dev/null 2>&1 && fail "Port $PORT is in use. Stop the running backend first."

DB_HOST_IN_FILE="$(env_value DB_HOST)"
case "$DB_HOST_IN_FILE" in
  ""|localhost|127.0.0.1) fail "apps/bff/.env.local points at the local database. Use pnpm dev for that." ;;
esac
case "$(env_value STRIPE_SECRET_KEY)" in
  sk_test_*|rk_test_*) ;;
  *) fail "STRIPE_SECRET_KEY in apps/bff/.env.local is not a test-mode key. Refusing to start." ;;
esac

echo "Backend will use the hosted database at: $DB_HOST_IN_FILE"
echo "Its scheduled jobs will run against that database until you stop this script."
if [ "${1:-}" != "--yes" ]; then
  read -r -p "This must be the Preview database, never production. Continue? [y/N] " answer
  [ "$answer" = "y" ] || [ "$answer" = "Y" ] || exit 1
fi

# The CLI signs forwarded events with its own secret, not the one in the env file.
WEBHOOK_SECRET="$(stripe listen --print-secret | tail -1)"
case "$WEBHOOK_SECRET" in whsec_*) ;; *) fail "Could not read the Stripe CLI webhook secret. Run: stripe login" ;; esac

echo "→ Forwarding Stripe test webhooks to http://127.0.0.1:$PORT/api/webhooks/stripe"
LISTEN_LOG="$(mktemp)"
stripe listen --all-snapshot --forward-to "http://127.0.0.1:$PORT/api/webhooks/stripe" >"$LISTEN_LOG" 2>&1 &
LISTEN_PID=$!
sleep 3
kill -0 "$LISTEN_PID" 2>/dev/null || fail "The Stripe listener stopped: $(grep -v whsec_ "$LISTEN_LOG" | tail -2)"

echo "→ Starting the backend on port $PORT"
cd "$ROOT"
# Shell values win over the env file, so drop any that would redirect the database.
env -u DB_HOST -u DB_PORT -u DB_DATABASE -u DB_SSL -u DB_USERNAME -u DB_PASSWORD \
  PORT="$PORT" STRIPE_WEBHOOK_SECRET="$WEBHOOK_SECRET" pnpm --filter @welpco/bff dev
