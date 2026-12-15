# Development

Setup, commands and tests. App rules: [CLAUDE.md](../CLAUDE.md), [backend](../apps/bff/CLAUDE.md),
[web](../apps/web/CLAUDE.md), [mobile](../apps/mobile/AGENTS.md).

## Prerequisites and toolchain

| Tool | Version | Pinned in |
|---|---|---|
| Node | 26 (Volta: 26.15.0) | `package.json` `engines` and `volta` |
| pnpm | 12 (12.29.0) | `package.json` `packageManager` and `volta` |
| Docker | with the `docker-compose` command | used by `pnpm dev:docker` and `scripts/` |

Main versions: Next.js 16, React 19, NestJS 12, TypeORM 1.x, Stripe SDK 23, Expo SDK 58,
TypeScript 6, ESLint 10, Jest 30, Vitest 5, Postgres 16. Versions shared by several workspaces sit
in the `catalog:` block of `pnpm-workspace.yaml`.

- Use pnpm only. In `apps/mobile`, add packages with `npx expo install <package>`.
- If `node -v` is not 26, put `$HOME/.volta/bin` first in `PATH`.
- pnpm refuses packages published less than one day ago. Pick an older version.

## First-time setup

```bash
pnpm install
pnpm dev:docker                                 # Postgres, Mailpit, MinIO
cp apps/bff/.env.example apps/bff/.env.local
cp apps/web/.env.example apps/web/.env.local
cp apps/admin/.env.example apps/admin/.env.local   # only if you run the admin app
pnpm db:migrate
pnpm seed:users
pnpm dev                                        # backend :3000, web :8081
```

`./scripts/setup-dev.sh` does the same for the backend and web. Call the file directly: `pnpm setup`
is a pnpm built-in, not this script. The backend starts with the example values as they are; add
Stripe test keys for payment flows. Then open `http://localhost:8081` (web),
`http://localhost:3000/api/docs` (Swagger, not served in production) and `http://localhost:8025`
(mail). Test accounts: [docs/mobile-test-accounts.md](../docs/mobile-test-accounts.md).

## Daily commands

| Command | What it does |
|---|---|
| `pnpm dev` | Backend and web in watch mode (`pnpm dev:pretty` prefixes the logs) |
| `pnpm dev:admin` | Admin (:8082) and backend |
| `pnpm dev:web`, `pnpm dev:services` | Web only, backend only |
| `pnpm dev:mobile` | Metro on :8083, see [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md) |
| `pnpm dev:docker`, `pnpm dev:logs` | Start the docker services, follow their logs |
| `pnpm dev:preview` | Backend in watch mode on the hosted Preview database named in `apps/bff/.env.local`, with Stripe test webhooks forwarded by the Stripe CLI. Asks before starting, refuses a local database or a live Stripe key. Its scheduled jobs act on that database while it runs |
| `pnpm build`, `pnpm type-check`, `pnpm test` | The Turborepo task in every workspace that has it |
| `pnpm lint` | ESLint in every workspace, then the design lint baseline |
| `pnpm check` | Type-check, lint, unit tests, build, design lint, message sync check, unused files |
| `pnpm knip` | Full unused-code report (files, exports, types, dependencies); only unused files fail `pnpm check` |
| `pnpm create:admin -- <email> <password>` | Create an admin account in the configured database |
| `pnpm i18n:sync-mobile` | Copy shared web messages to mobile after editing `apps/web/messages` |

Run a script in one workspace with `pnpm --filter @welpco/<name> <script>`, for example
`pnpm --filter @welpco/bff test`, `pnpm --filter @welpco/design-system dev` (Storybook on :6006) or
`pnpm --filter @welpco/bff stripe:listen` (forwards Stripe webhooks to the local backend).

## Local services

`docker-compose.yml` starts these. The credentials are the committed development defaults.

| Service | Container | Ports | Notes |
|---|---|---|---|
| Postgres 16 | `welpco-postgres` | 5432 | User `welpco`, password `welpco_dev`, database `welpco_dev`. `scripts/init-db.sh` adds `uuid-ossp` and `pg_trgm`. |
| Mailpit | `welpco-mailpit` | 1025 SMTP, 8025 UI | Catches every mail the backend sends. |
| MinIO | `welpco-minio` | 9000 S3 API, 9001 console | Root user `welpco_minio`, password `welpco_minio_dev`. |
| MinIO init | `welpco-minio-init` | none | Runs once: creates bucket `welpco-dev`, public read on `profiles/` and `portfolio/`. |

## Environment variables

Each app reads its own `.env.local` (git-ignored), created from the `.env.example` next to it. The
root `.env.example` is read by nothing. For the backend, variables set in the shell win over the
file.

### Backend (`apps/bff/.env.local`)

| Name | Purpose | Required |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | Postgres connection | Optional locally (default to the docker values) |
| `DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED`, `PGSSLMODE` | Postgres TLS; on when `NODE_ENV=production` | Optional; `DB_SSL=false` locally |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Token signing | Required |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Token lifetimes (default `15m`, `7d`) | Optional |
| `GOOGLE_MAPS_API_KEY` | Geocoding. Any non-empty value lets the backend start | Required |
| `PORT`, `NODE_ENV` | Listen port (default 3000), mode | Optional |
| `FRONTEND_URL`, `PUBLIC_APP_URL`, `CORS_ORIGINS` | Links in mail, mail logo base, allowed origins | Optional locally |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments and webhook check. Test-mode keys only | For payment flows |
| `STRIPE_BOOKING_TAX_CODE`, `PAYMENT_AUTHORIZATION_*` (four) | Tax code, card authorization timing | Optional |
| `TURNSTILE_SECRET_KEY` | Human check on signup and password reset. Unset skips it outside production | Optional locally |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `RESEND_API_KEY` | Mail. Defaults to Mailpit; a Resend key takes over | Optional |
| `SMS_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | SMS. Without Twilio values, messages are logged | Optional |
| `AWS_S3_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE`, `S3_PUBLIC_URL` | Object storage; the example values target MinIO | For uploads |
| `S3_BUCKET_EVIDENCE`, `S3_REGION`, `S3_PRESIGN_TTL_SECONDS` | Overrides for presigned links | Optional |
| `CERTN_API_ENABLED`, `CERTN_API_KEY`, `CERTN_API_BASE_URL`, `CERTN_IDENTITY_CHECK_MODE`, `CERTN_WEBHOOK_SECRET`, `BACKGROUND_CHECK_APPLICANT_URL`, `BACKGROUND_CHECK_APPLICANT_URL_FR` | Background checks | Optional |
| `PUSH_NOTIFICATIONS_ENABLED`, `EXPO_ACCESS_TOKEN` | Push through Expo. Unset means on, except under Jest | Optional |
| `DISABLE_RATE_LIMIT` | `true` turns the auth rate limit off (set by `scripts/test-local.sh`) | Optional |
| `TRUST_PROXY_HOPS` | Proxies trusted to report the visitor's address (`req.ip`). Unset means 1 on Vercel, 0 elsewhere | Optional |
| `VERCEL_TOKEN`, `VERCEL_WEB_PROJECT_ID`, `VERCEL_TEAM_ID`, `VERCEL_TEAM_SLUG` | Admin web analytics report | Optional |

### Web (`apps/web/.env.local`)

| Name | Purpose | Required |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend origin (default `http://localhost:3000`) | Optional locally |
| `NEXTAUTH_SECRET` or `AUTH_SECRET` | Session signing | Required in production |
| `NEXT_PUBLIC_UI_V2` | `off`, `opt-in` or `on`. Unset: `opt-in` in development, `off` in production | Optional |
| `NEXT_PUBLIC_S3_PUBLIC_URL` | Storage origin allowed by the CSP; same as the backend `S3_PUBLIC_URL` | For photos locally |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe.js, same mode as the backend key | For payment screens |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Turnstile widget; contact form check | Optional locally |
| `NEXT_PUBLIC_DEFAULT_SEARCH_POSTAL`, `NEXT_PUBLIC_DEFAULT_COUNTRY_CODE` | Search defaults | Optional |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`, `PUBLIC_APP_URL` | Public origin for share links, sitemap, mail logo | Optional |
| `BFF_INTERNAL_URL`, `AUTH_INTERNAL_API_URL`, `INTERNAL_API_URL` | Backend origin for server-side calls | Optional |
| `CONTACT_INBOX`, `RESEND_API_KEY`, `SMTP_*` | Contact form mail | Optional |
| `NEXT_PUBLIC_ZOHO_SALESIQ_ENABLED`, `..._WIDGET_CODE`, `..._SCRIPT_SRC` | Chat widget on public pages | Optional |
| `NEXT_PUBLIC_ENABLE_SW_IN_DEV`, `PROXY_DEBUG` | Service worker in development; request logs from `proxy.ts` | Optional |

Playwright also reads `apps/web/.env.test.local` (see `.env.test.example`): `PLAYWRIGHT_TEST_BASE_URL`
and `TEST_USER_*`, `TEST_WELPER_*`. All optional; the defaults are port 8081 and the seeded accounts.

### Admin (`apps/admin/.env.local`)

| Name | Purpose | Required |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend origin (default `http://localhost:3000`) | Optional locally |
| `NEXT_PUBLIC_WEB_URL` | Web app origin, for share-card downloads | Optional locally |
| `NEXTAUTH_SECRET` or `AUTH_SECRET`, `NEXTAUTH_URL` | Session signing, canonical admin URL | Required in production |
| `NEXT_PUBLIC_ADMIN_MAP_TILE_URL`, `NEXT_PUBLIC_ADMIN_MAP_ATTRIBUTION` | Map tiles for the distribution report | Optional |

### Mobile (`apps/mobile/.env.local`, EAS environment for builds)

| Name | Purpose | Required |
|---|---|---|
| `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL` | Backend and web origins. Unset in development: the Metro host on ports 3000 and 8081 | https URLs required for staging and production builds |
| `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe payment sheet | For payment screens |
| `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Crash reporting, source-map upload at build | Optional |
| `APP_VARIANT`, `EAS_PROJECT_ID` | Set by the EAS build profile; app name and id, push project | Set by EAS |

## Database

**Local only.** Migrations, seeds and tests write to the docker Postgres. The scripts read `DB_*`
from `apps/bff/.env.local`, and shell values win. If that file does not hold the `.env.example`
values, put the local ones in front of every command that writes data:

```bash
DB_HOST=localhost DB_PORT=5432 DB_USERNAME=welpco DB_PASSWORD=welpco_dev DB_DATABASE=welpco_dev DB_SSL=false pnpm db:migrate
```

### Migrations

- The schema changes through migrations only; `synchronize` is off.
- Files: `apps/bff/src/domains/<domain>/migrations/<14-digit timestamp>-<Name>.ts` (three older
  ones sit in `apps/bff/src/database/migrations/`).
- `pnpm db:migrate` runs `src/database/run-migrations.ts`. It finds every `migrations/*-*.ts` file
  under `apps/bff/src` by glob, skips the classes already recorded in the `migrations` table and
  runs the rest in timestamp order, each in its own transaction.
- To add one, run `pnpm db:migration:create <domain> <Name>`, for example
  `pnpm db:migration:create dispute AddDisputeDeadline`. It writes an empty file named with the
  current time as `YYYYMMDDHHMMSS` and a class ending with the same digits
  (`20261212000001-AddBookingSeries.ts` exports `AddBookingSeries20261212000001`). Write `up` and
  `down`, update the entity, then migrate.
- To start over, `./scripts/reset-db.sh` empties `welpco_dev`; then migrate and seed. Ignore the
  script's closing message: the backend never creates tables on start.

### Seeds

`ts-node` scripts in `apps/bff/src/database/seeds/`. They need a migrated database and can be re-run.

| Command | Creates | Guard |
|---|---|---|
| `pnpm seed:users` | Five test accounts (two customers, two welpers, one admin), the category tree, questions, FAQ and static content, holidays, demo welpers for search (including 30 in Quebec). Ends with a validation step | Refuses a production-like target |
| `pnpm seed:e2e-fixtures` | One in-progress booking between the e2e customer and e2e welper | Refuses any host that is not local |
| `pnpm --filter @welpco/bff seed:payout-test-bookings` | Two accounts and five completed, released bookings on past Saturdays, with payout ledger rows | Refuses a production-like target |
| `pnpm --filter @welpco/bff seed:service-questions` | The full booking question set per subcategory; replaces existing links unless `REPLACE_SERVICE_QUESTIONS=0` | Refuses a production-like target |
| `pnpm clean:non-admin-users -- --yes` | Nothing: deletes every non-admin user and their data | Needs `--yes` |

"Production-like" means `NODE_ENV=production`, a database name containing `prod`, or
`SEED_ENV=production`. It is not a host check, so the rule at the top of this section still applies.

## Tests

| Kind | Where | Run |
|---|---|---|
| Backend unit (Jest) | `apps/bff/src/**/*.spec.ts` | `pnpm --filter @welpco/bff test` |
| Backend end-to-end (Jest, Supertest) | `apps/bff/test/*.e2e-spec.ts` | `pnpm test:e2e:local` |
| Web end-to-end (Playwright) | `apps/web/e2e/` | `pnpm test:web:local` |
| Mobile unit (jest-expo) | `apps/mobile/src/**/*.test.ts(x)` | `pnpm --filter @welpco/mobile test` |
| Package unit | `packages/api-client`, `domain`, `validation` (Vitest); `sms`, `eslint-plugin-design` (`node --test`) | `pnpm --filter @welpco/domain test` |

The web and admin apps each have a few `node:test` files under `lib/` (`*.spec.ts`, run with
`pnpm --filter @welpco/web test` or `pnpm --filter @welpco/admin test`). `pnpm test` runs every `test` script above through
Turborepo; it does not run the end-to-end suites.

- **`pnpm check`** runs `turbo run type-check lint test build`, then the design lint baseline, the
  message sync check and `pnpm check:unused-files` (knip: a source file nothing imports fails the
  check; delete it, or list it under `ignore` in `knip.json` if it is kept on purpose). It sets placeholder database variables (`DB_PORT=1`, `DB_DATABASE=none`).
- **`scripts/test-local.sh`** needs the `welpco-postgres` container. It copies `welpco_dev` to
  `welpco_regress_<process id>`, exports `DB_*` for the copy, runs the suite and drops the copy on exit.
  `welpco_dev` is only read. The copy is made by `scripts/scratch-db.sh`, which also works while
  `pnpm dev` is connected to `welpco_dev` (it then dumps and restores instead of a template copy).
- **`pnpm test:e2e:local [jest args]`** runs the backend end-to-end specs in one process on the copy,
  for example `pnpm test:e2e:local auth.e2e-spec`.
- **`pnpm test:web:local [playwright args]`** uses ports 3000 and 8081, or the next free ones when a dev server holds them. It builds the backend,
  starts it on the copy (log: `apps/bff/.test-local-bff.log`), builds the web app with
  `NEXT_PUBLIC_UI_V2=opt-in`, serves that build with `next start` (log: `apps/web/.test-local-web.log`)
  and runs Playwright against it. The tests see production behaviour (link prefetch, service worker),
  not the dev server's. Global setup runs `pnpm seed:users` and
  `pnpm seed:e2e-fixtures` and only warns if they fail. Projects: `chromium` (classic), `next-ui`
  (v2). Install the browser once with `pnpm --filter @welpco/web test:e2e:install`.
- Avoid `pnpm --filter @welpco/web test:e2e`: it uses the servers already running and seeds the
  database named in `apps/bff/.env.local`.
- Backend Jest needs `NODE_OPTIONS=--experimental-vm-modules` (the package scripts set it).
  `*.postgres.spec.ts` specs are skipped unless `PROMO_TEST_DATABASE_URL` is set.

### Manual check on a throwaway database

For a click-through that writes data, run the backend on a copy so `welpco_dev` and its seeded
accounts stay as they are.

```bash
pnpm db:scratch create                 # copies welpco_dev to welpco_scratch (works next to pnpm dev)
pnpm --filter @welpco/bff build
cd apps/bff && DB_HOST=localhost DB_PORT=5432 DB_DATABASE=welpco_scratch DB_SSL=false TURNSTILE_SECRET_KEY= node dist/main.js
pnpm dev:web                           # second terminal, from the repo root: web on 8081
pnpm db:scratch drop                   # when done
```

- Stop `pnpm dev` first if it holds port 3000. `pnpm db:scratch create <name>` takes another name
  (`welpco_<something>`); the script refuses `welpco_dev`.
- An empty `TURNSTILE_SECRET_KEY` turns the human check off for the run.
- **Mail.** Every email lands in Mailpit: the UI is `http://localhost:8025`, the list is
  `GET http://localhost:8025/api/v1/messages`, one message is `GET /api/v1/message/<ID>` and
  `DELETE /api/v1/messages` empties the inbox. Verification and confirmation codes are read there.
- **Accounts.** The seeded sign-ins are in `apps/bff/src/database/seeds/seed.ts`; the account the
  Playwright suite uses is in `apps/web/e2e/helpers/test-helpers.ts`.
- **Classic or v2.** The cookie `welpco_ui` (`classic` or `next`) picks the dashboard for the browser
  (`apps/web/lib/ui-version.ts`).
- **Stripe.** `pnpm --filter @welpco/bff stripe:listen` forwards test-mode webhooks; start the backend
  with `STRIPE_WEBHOOK_SECRET` set to the value `stripe listen --print-secret` gives.

## Git hooks

Husky installs the hooks on `pnpm install`. Do not skip them with `--no-verify`.

- `pre-commit` runs lint-staged: ESLint on staged `.ts` and `.tsx` files with the rules of their
  workspace, and the message sync check when a message file is staged.
- `pre-push` runs `turbo run type-check lint test` (cached), `pnpm check:design-lint` and
  `pnpm check:mobile-messages`.

## CI

`.github/workflows/ci.yml` runs on every push and pull request to `main` and `preview`: install with
the frozen lockfile, then `pnpm check`. Node comes from `volta.node` and pnpm from `packageManager`
in the root `package.json`, so a version bump there moves CI too. It needs no database and no
secrets, and it does not run the end-to-end suites (see the [backlog](backlog.md)).

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Backend exits with "GOOGLE_MAPS_API_KEY is not configured" | The value is empty. Any non-empty value works locally. |
| Refresh returns 401 after a backend restart | `JWT_REFRESH_SECRET` changed. Keep it stable in `.env.local`. |
| Jest: "Must use import to load ES Module" | Jest was called without `NODE_OPTIONS=--experimental-vm-modules`. Use the package scripts. |
| `test-local.sh`: "Could not copy welpco_dev" | Something is connected to the database. Stop `pnpm dev` and retry. |
| `test-local.sh`: "Port 3000 is in use" or 8081 | Stop the running backend or web app. |
| Playwright: "Executable doesn't exist" | Run `pnpm --filter @welpco/web test:e2e:install`. |
| Mobile signup cannot get past the human check | The web app must be running too; see [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md). |
