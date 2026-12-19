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
    export NODE_OPTIONS=--experimental-vm-modules NODE_ENV=test TZ=UTC
    export DB_HOST=127.0.0.1 DB_PORT="${port##*:}" DB_DATABASE=integration DB_SSL=false
    export DB_USERNAME=postgres DB_PASSWORD=disposable STRIPE_SECRET_KEY='' STRIPE_WEBHOOK_SECRET=''
    jest --runInBand 'postgres[.]spec[.]ts$'

    # Some historical migrations require seeded content. Use the entity schema
    # on this empty disposable database, just like the receipt recovery tests.
    ts-node test/helpers/prepare-payment-db.ts
    # The full Nest app validates these at startup. Payment tests use neither service.
    export AWS_S3_REGION=ca-central-1 AWS_S3_BUCKET=disposable-test GOOGLE_MAPS_API_KEY=test-placeholder
    jest --runInBand --config ./test/jest-e2e.json \
      '(dispute|stripe-webhook-claim|payout-resume|payout-unpayable-welper|late-fee-payout)[.]e2e-spec[.]ts$'
    FRONTEND_URL=http://localhost:8080 jest --runInBand --config ./test/jest-e2e.json booking-adhoc-availability -t 'booking lifecycle|calendar subscriptions'
    exit 0
  fi
  sleep 1
done
docker logs "$container" >&2
echo "Disposable Postgres did not become ready within 60 seconds." >&2
exit 1
