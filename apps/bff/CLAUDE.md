# Backend (`@welpco/bff`)

NestJS 12 on Express 5, TypeORM 1.x on Postgres, Stripe. CommonJS, bundled by webpack into `dist/main.js`.

## Layout

- `src/domains/<domain>/` — business logic, entities, migrations. Fourteen domains: booking,
  communication, content-management, dispute, geocode, job-posting, notification, payment,
  profile-management, promotions, review, safety-verification, service-discovery, user-management.
- `src/modules/` — thin HTTP controllers for auth, users, profiles, content, notifications, uploads.
- `src/common/` — guards, filters, interceptors, shared utilities.
- `src/database/` — data source options, migration runner, seeds.
- `test/` — end-to-end specs (`*.e2e-spec.ts`, config `test/jest-e2e.json`). Unit specs sit next to the code as `*.spec.ts`.

## Running

```bash
pnpm --filter @welpco/bff dev        # watch mode, http://localhost:3000/api, Swagger at /api/docs
pnpm --filter @welpco/bff build      # dist/main.js
pnpm --filter @welpco/bff test       # unit tests
pnpm test:e2e:local                  # from the repo root: end-to-end on a throwaway copy of the dev database
```

Configuration is read from `apps/bff/.env.local`. Variables set in the shell win over the file, so
always pass the `DB_*` variables explicitly when a command writes data (see the root `CLAUDE.md`).

## Things that bite

- **Jest needs `NODE_OPTIONS=--experimental-vm-modules`.** NestJS 12 packages are ESM-only. The
  package scripts set the flag; add it yourself when calling `node_modules/.bin/jest` directly,
  or 72 suites fail with "Must use import to load ES Module".
- **Node 26 at runtime.** The CommonJS entrypoint loads ESM-only Nest packages with `require()`.
  Keep this enabled in `vercel.json` for the function runtime. Check `/api/health` after deployment
  because the build can succeed even if the function fails at startup.
- **Filters reject `null` and `undefined`.** `where: { id: undefined }` throws instead of dropping
  the condition. Build the filter conditionally, and use `IsNull()` to match SQL `NULL`.
- **`select` and `relations` take objects,** not string arrays: `relations: { user: true }`.
- **No deep imports from `typeorm/...`.** They break the `ts-node` scripts (migrations, seeds).
- **Migrations, never `synchronize`.** Create one from the repo root with
  `pnpm db:migration:create <domain> <Name>`: it writes `src/domains/<domain>/migrations/<14-digit timestamp>-<Name>.ts`;
  the runner finds it by path and runs in timestamp order.
  Run with `pnpm db:migrate` against the local database only.
- **Real-database unit specs** (`*.postgres.spec.ts`) run separately with `pnpm test:postgres` from the root.
- **No bare `fetch()`.** Call `fetchJson` from `src/common/http/fetch-json.ts`. The Vercel build types the
  global `Response` as Express's, so `res.ok` or `res.headers` compile locally and fail the deployment. ESLint enforces it.
- **Webpack builder is deprecated** in the Nest CLI (Rspack is the successor). The notice on every build is expected.

## Stripe

- The API version is pinned in `src/domains/payment/stripe-client.ts`. Upgrade the SDK and that
  constant together, and make sure the webhook endpoint in the Stripe dashboard uses the same version.
- Local keys are test-mode only. Never use a live key locally.
- Restrict payment method types with `allowed_payment_method_types`; `payment_method_types` was removed.
- Webhooks arrive at `POST /api/webhooks/stripe` and are verified against `STRIPE_WEBHOOK_SECRET`.

## Docs

`documentation/architecture.md` for the overall design, `documentation/domains/money.md` for booking,
payment, payout and dispute rules.
