# Welpco

Services marketplace: customers find, book and pay welpers (local service providers). This
repository is a pnpm workspace run with Turborepo. It holds the web app, the admin app, the backend
API, the mobile app and the packages they share.

## Prerequisites

- Node 26 and pnpm 12. Both are pinned through Volta in `package.json`.
- Docker with the `docker compose` command, for Postgres, Mailpit and MinIO.
- Optional: Xcode with an iOS simulator for the mobile app, the Stripe CLI for local webhooks.

Run `pnpm doctor:repo` to check tools, hooks, dependencies and local service settings.
See [developer setup and timings](documentation/development.md#local-diagnostics-and-editors).

## Quick start

```bash
git clone <repository-url> welpco-monorepo && cd welpco-monorepo
pnpm install --frozen-lockfile
pnpm dev:docker                                 # Postgres, Mailpit, MinIO
cp apps/bff/.env.example apps/bff/.env.local    # local defaults
pnpm db:migrate                                 # local database only
pnpm seed:users                                 # test accounts, categories, content, demo welpers
pnpm dev                                        # backend on :3000, web on :8081
```

`pnpm setup:local` runs the same steps in one go. Test accounts are listed in
[docs/mobile-test-accounts.md](docs/mobile-test-accounts.md). Migrations, seeds and tests run
against the local docker Postgres only; see [documentation/development.md](documentation/development.md).

## Apps

| Path | What | Port |
|---|---|---|
| `apps/web` | Customer and welper web app (Next.js) | 8081 |
| `apps/admin` | Admin app (Next.js) | 8082 |
| `apps/bff` | Backend API (NestJS, TypeORM, Postgres, Stripe) | 3000, Swagger at `/api/docs` |
| `apps/mobile` | Mobile app (Expo, React Native) | Metro 8083 |
| `apps/design-system` | Storybook for `packages/ui` | 6006 |

Shared code lives in `packages/`: `ui`, `ui-native`, `domain`, `validation`, `api-client`, `types`,
`database`, `email`, `sms`, `eslint-config`, `eslint-plugin-design`.

## Documentation

| File | Covers |
|---|---|
| [documentation/development.md](documentation/development.md) | Setup, scripts, tests, migrations, seeds, environment variables |
| [documentation/architecture.md](documentation/architecture.md) | Backend, auth, web (classic and v2), admin, mobile |
| [documentation/conventions.md](documentation/conventions.md) | Code conventions and guardrails |
| [documentation/design.md](documentation/design.md) | Design rules and v2 tokens |
| [documentation/domains/money.md](documentation/domains/money.md) | Booking, payment, payout and dispute rules |
| [documentation/domains/other.md](documentation/domains/other.md) | Business rules of the remaining domains |
| [documentation/operations.md](documentation/operations.md) | Deployment and the payout runbook |
| [documentation/backlog.md](documentation/backlog.md) | Known open work |
| [docs/mobile-app-plan.md](docs/mobile-app-plan.md) | Mobile roadmap and scope |

## Claude instructions

[CLAUDE.md](CLAUDE.md) covers the whole repository. [apps/bff/CLAUDE.md](apps/bff/CLAUDE.md),
[apps/web/CLAUDE.md](apps/web/CLAUDE.md) and [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md) (loaded
through `apps/mobile/CLAUDE.md`) cover one app each. Read the one for the app you change.
