#!/usr/bin/env bash
# Creates or drops a throwaway copy of the local dev database, for a manual
# check or a test run that writes data.
#
#   scripts/scratch-db.sh create [name]   # default name: welpco_scratch
#   scripts/scratch-db.sh drop   [name]
#
# Only ever talks to the docker Postgres on localhost. The dev database is read
# (copied), never written.
set -euo pipefail

ACTION="${1:-}"
NAME="${2:-welpco_scratch}"
CONTAINER="welpco-postgres"
SOURCE_DB="welpco_dev"

fail() { echo "✗ $*" >&2; exit 1; }
psql_admin() { docker exec "$CONTAINER" psql -U welpco -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

case "$ACTION" in create|drop) ;; *) fail "usage: scripts/scratch-db.sh <create|drop> [name]" ;; esac
[[ "$NAME" =~ ^welpco_[a-z0-9_]+$ ]] || fail "The name must look like welpco_<something> (lower case, digits, underscores)."
[ "$NAME" != "$SOURCE_DB" ] || fail "$SOURCE_DB is the dev database, not a throwaway copy."
docker ps --format '{{.Names}}' | grep -qx "$CONTAINER" || fail "$CONTAINER is not running. Start it with: pnpm dev:docker"

psql_admin -c "DROP DATABASE IF EXISTS $NAME WITH (FORCE);" >/dev/null 2>&1

if [ "$ACTION" = "drop" ]; then
  echo "→ Dropped $NAME"
  exit 0
fi

# A template copy is exact and instant, but Postgres refuses it while anything
# is connected to the source, such as a running `pnpm dev`. A dump and restore
# works next to a running backend and gives the same schema, data and extensions.
if psql_admin -c "CREATE DATABASE $NAME TEMPLATE $SOURCE_DB;" 2>/dev/null; then
  echo "→ Copied $SOURCE_DB to $NAME"
else
  psql_admin -c "CREATE DATABASE $NAME;"
  # The dump empties search_path, and the earthdistance functions behind the
  # location index then cannot find their own types. Drop that one line: every
  # object in the dump is schema-qualified, so the default path is safe.
  docker exec "$CONTAINER" sh -c \
    "pg_dump -U welpco --no-owner $SOURCE_DB | sed '/set_config(.search_path/d' | psql -U welpco -d $NAME -v ON_ERROR_STOP=1 -q" >/dev/null \
    || { psql_admin -c "DROP DATABASE IF EXISTS $NAME WITH (FORCE);" >/dev/null 2>&1; fail "Could not copy $SOURCE_DB to $NAME."; }
  echo "→ Copied $SOURCE_DB to $NAME (dump and restore: $SOURCE_DB is in use)"
fi
