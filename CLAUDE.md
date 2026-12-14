# Welpco monorepo

Services marketplace: customers find, book and pay welpers (local service providers).
pnpm workspace run with Turborepo.

## Layout

| Path | What | Port |
|---|---|---|
| `apps/web` | Customer and welper web app (Next.js) | 8081 |
| `apps/admin` | Admin app (Next.js) | 8082 |
| `apps/bff` | Backend API (NestJS, TypeORM, Postgres, Stripe) | 3000, Swagger at `/api/docs` |
| `apps/mobile` | Mobile app (Expo, React Native) | Metro 8083 |
| `apps/design-system` | Storybook for `packages/ui` | 6006 |
| `packages/ui`, `packages/ui-native` | Shared web and native components | |
| `packages/domain`, `validation`, `api-client`, `types` | Shared logic, Zod schemas, typed API client | |
| `packages/database`, `email`, `sms` | Backend helpers | |
| `packages/eslint-plugin-design`, `eslint-config` | Lint rules | |

`apps/bff`, `apps/web` and `apps/mobile` have their own `CLAUDE.md`. Read it before working there.

## Toolchain

- Node 26 and pnpm 12, pinned through Volta. If `node -v` is not 26, put `$HOME/.volta/bin` first in `PATH`.
- pnpm only. Never `npm install` or `yarn`. In `apps/mobile`, add packages with `npx expo install`.
- Shared versions live in the `catalog:` block of `pnpm-workspace.yaml`.
- pnpm refuses packages published less than one day ago. Pick an older version. Do not add
  `minimumReleaseAgeExclude` entries unless the owner asks, and check `git diff pnpm-workspace.yaml`
  after every install: pnpm can add them on its own.

## Commands

```bash
pnpm dev:docker          # Postgres, Mailpit (mail UI :8025), MinIO
pnpm dev                 # backend + web
pnpm check               # type-check, lint, unit tests, build, design lint, message sync, unused files
pnpm test:e2e:local      # backend end-to-end tests on a throwaway database
pnpm test:web:local      # web Playwright suite on a throwaway database
pnpm db:migrate          # run migrations (local database only)
pnpm db:scratch create   # throwaway copy of the dev database (drop it with: pnpm db:scratch drop)
```

Run one workspace with `pnpm --filter @welpco/<name> <script>`.

## Rules

- **Local database only.** Tests, migrations, seeds and anything that writes data run against the
  docker Postgres (`localhost:5432`). The hosted Neon database is staging and production: never
  point a command at it. `pnpm check` and the `:local` scripts set the database variables themselves;
  when you start the backend or Jest by hand, pass `DB_HOST=localhost DB_PORT=5432 DB_DATABASE=welpco_dev DB_SSL=false`.
- **Never read or print `.env` files** beyond what a task needs, and never print secret values.
- **Git hooks stay on.** `pre-commit` lints staged files; `pre-push` runs type-check, lint, tests,
  design lint and the message sync. Do not use `--no-verify`.
- **Translations.** After changing `apps/web/messages/{en,fr}.json`, run `pnpm i18n:sync-mobile`.
- **Two web UIs.** The classic dashboard and the redesigned one ("v2", `apps/web/components/next`)
  live side by side and must not import each other. New work goes into v2; classic must keep working.
- **Commits.** Short conventional subject (`fix: …`, `chore: …`). No co-author or tool attribution lines.
- **Formatting.** Do not run Prettier across existing files; keep diffs to the lines you change.

## Documentation

| File | Covers |
|---|---|
| `documentation/development.md` | Setup, scripts, tests, migrations, seeds, environment variables |
| `documentation/architecture.md` | Backend, auth, web (classic and v2), admin, mobile |
| `documentation/conventions.md` | Code conventions and guardrails |
| `documentation/design.md` | Design rules and v2 tokens |
| `documentation/domains/money.md` | Booking, payment, payout and dispute rules |
| `documentation/domains/other.md` | Business rules of the remaining domains |
| `documentation/operations.md` | Deployment and the payout runbook |
| `documentation/backlog.md` | Known open work |

The docs describe intent; the code is the source of truth. If they disagree, trust the code and fix the doc.
