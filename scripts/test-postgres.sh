#!/usr/bin/env bash
# Run from apps/bff. Never inherit a database URL or reuse application data.
set -euo pipefail
container=$(docker run -d --rm -p 127.0.0.1::5432 \
  -e POSTGRES_PASSWORD=disposable -e POSTGRES_DB=integration postgres:16.6-alpine)
trap 'docker rm -f "$container" >/dev/null' EXIT
for attempt in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d integration >/dev/null; then
    port=$(docker port "$container" 5432/tcp)
    export PROMO_TEST_DATABASE_URL="postgresql://postgres:disposable@${port}/integration"
    NODE_OPTIONS=--experimental-vm-modules jest --runInBand 'postgres[.]spec[.]ts$'
    exit 0
  fi
  sleep 1
done
docker logs "$container" >&2
echo "Disposable Postgres did not become ready within 60 seconds." >&2
exit 1
