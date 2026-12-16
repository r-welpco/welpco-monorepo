# Conventions

Rules visible in the code or enforced by tooling. Structure: [architecture.md](architecture.md).
Pitfalls per app: [`CLAUDE.md`](../CLAUDE.md), [`apps/bff/CLAUDE.md`](../apps/bff/CLAUDE.md),
[`apps/web/CLAUDE.md`](../apps/web/CLAUDE.md), [`apps/mobile/AGENTS.md`](../apps/mobile/AGENTS.md).

## Guardrails

- **Local database only.** Never point a command that writes data at the hosted Neon database.
  Pass `DB_HOST=localhost DB_PORT=5432 DB_DATABASE=welpco_dev DB_SSL=false` when starting the BFF,
  Jest, migrations or seeds by hand. See [development.md](development.md).
- **Hooks stay on.** No `--no-verify`. `pre-commit` runs lint-staged; `pre-push` runs type-check,
  lint, unit tests, the design-lint baseline and the message sync check (`.husky/`).
- **pnpm only.** In `apps/mobile`, add packages with `npx expo install`. Shared versions come from
  the `catalog:` block in `pnpm-workspace.yaml`.
- **No Prettier sweeps.** Keep a diff to the lines you change. Never print secrets.

## Naming

| Thing | Convention | Example |
|---|---|---|
| Files, everywhere | kebab-case | `booking-state-machine.ts`, `bookings-screen.tsx` |
| BFF files | Role suffix: `.module`, `.controller`, `.service`, `.entity`, `.dto`, `.guard`, `.util` | `payout-batch.service.ts` |
| Migrations | `<14-digit timestamp>-<PascalName>.ts`, class `<PascalName><timestamp>` | `20261212000001-AddBookingSeries.ts` |
| Database | Tables and columns snake_case, set with `name:` on the decorator | `@Column({ name: 'booking_id' })` |
| React hooks | `use-*.ts` | `apps/web/lib/hooks/use-bookings.ts` |
| v2 styles | One CSS file next to the component, `nx-` classes, `--nx-*` tokens | `components/next/ui/dialog.css` |

## Backend

- **Domain or module.** Business logic, entities, DTOs and migrations go in
  `src/domains/<domain>/` (`dto/`, `entities/`, `migrations/`). `src/modules/` is only for
  controllers that combine several domains; a module there owns no entities. Add each new entity
  to `allEntities` in `src/database/database.module.ts`.
- **Validation is class-validator.** Bodies and queries are DTO classes with `class-validator`
  and Swagger `@ApiProperty` decorators. An unknown property is a 400 (`forbidNonWhitelisted`,
  `src/main.ts:103`). Zod is not used in the BFF. Public free text (bio, offerings) goes through
  `src/common/validators/marketplace-description.validator.ts`.
- **Auth is opt-in.** Add `@UseGuards(JwtAuthGuard, RolesGuard)` and `@Roles(...)`, or the route
  is public. Read the user with `@CurrentUser()`. Bookable and payment actions also take
  `EmailVerifiedGuard`. Protected routes carry `@ApiBearerAuth('JWT-auth')`.
- **Errors.** Throw Nest HTTP exceptions. When the client must react to a specific case, pass a
  stable `code`: `new ForbiddenException({ code: 'EMAIL_VERIFICATION_REQUIRED', message })`. The
  filter returns `{ statusCode, timestamp, path, method, message }` and copies only `code`,
  `missingFields`, `nextStep`, `violations` and `fields` from the exception body
  (`src/common/filters/http-exception.filter.ts:51`). Any other extra field is dropped.
- **TypeORM.** Inject repositories with `@InjectRepository`. Schema changes are migrations, never
  `synchronize`. Money flows use transactions and row locks; follow the surrounding code. The
  TypeORM 1.x rules are in [`apps/bff/CLAUDE.md`](../apps/bff/CLAUDE.md).
- **Scheduled work** must be safe to run twice: claim rows with a conditional update, as
  `booking-reminder.service.ts` does. Do not keep state that must survive a restart in memory.

## API client and shared code

- Web and mobile call the BFF only through `packages/api-client`. Add or extend a file in
  `src/services/` there. Web then needs a re-export file in `apps/web/lib/services/` that imports
  `@/lib/api/client` first; mobile imports `@welpco/api-client/services/*` directly.
- The BFF does not share types with the clients. Response types are written by hand in
  `packages/api-client/src/types.ts` or the service file. Change both sides together. A new error
  `code` also goes in `API_ERROR_CODES` (`packages/api-client/src/error-codes.ts`).
- Client-side validation uses the Zod schema factories and constants in `packages/validation`.
  They mirror the DTO rules; change the DTO and the schema together. Apps pass in the messages.
- Rules that web and mobile must agree on (pricing, status, readiness, windows) go in
  `packages/domain` as pure functions with a test, not in an app.
- The admin app has its own client and services in `apps/admin/lib/`.

## Web

- **Classic or v2.** New work goes into v2: screens in `components/next/screens/<screen>/`,
  primitives in `components/next/ui/`, routes in `app/(dashboard-next)/next-ui/dashboard/`. A v2
  route also needs an entry in `NEXT_UI_ROUTES` (`lib/ui-version.ts:43`). Classic must keep working.
- **Import boundary** (`apps/web/eslint.config.mjs:11`, errors). Classic code (`app/(dashboard)`,
  `app/(receipt)`, `components/layout`, `components/features`) may not import `components/next`,
  `app/(dashboard-next)` or `messages/next`. v2 may not import `components/layout`,
  `app/(dashboard)` or `app/(receipt)`. v2 may use `components/features`, `lib/hooks` and
  `lib/services`; those are shared.
- **React Compiler lint rules** are errors in v2 and warnings in classic (`eslint.config.mjs:59`).
- A new top-level URL segment must be registered in `i18n/locale-routes.ts`, or `proxy.ts` 404s it.

## i18n

- Every user-facing string has an English and a French entry.
- Classic and shared strings: `apps/web/messages/{en,fr}.json`. v2 strings:
  `apps/web/messages/next/<screen>.{en,fr}.json`, registered in `messages/next/index.ts` and read
  with `useTranslations("next.<screen>.…")`.
- After editing `apps/web/messages/{en,fr}.json`, run `pnpm i18n:sync-mobile` and commit the
  generated files in `apps/mobile/src/i18n/messages/web/`; never edit those by hand. To share
  another namespace, add it to `SHARED_NAMESPACES` in `scripts/sync-mobile-messages.mjs`.
- Mobile-only strings: `apps/mobile/src/i18n/messages/mobile/`. A Jest test fails when English
  and French keys differ (`apps/mobile/src/i18n/__tests__/messages.test.ts`).
- User-visible copy says "Sign in" and "Sign out" (lint rule `canonical-signin-signout`).

## Tests

| What | Where | Runner |
|---|---|---|
| BFF unit | `*.spec.ts` next to the code | Jest |
| BFF against a real database | `*.postgres.spec.ts`; run separately with `pnpm test:postgres` from the root | Jest |
| BFF end-to-end | `apps/bff/test/*.e2e-spec.ts`, helpers in `test/helpers/` | Jest, `pnpm test:e2e:local` |
| `api-client`, `domain`, `validation` | `*.test.ts` next to the code | Vitest |
| `sms`, `eslint-plugin-design` | `*.test.ts` / `src/rules/*.test.js` next to the code | `node --test` |
| Mobile | `__tests__/` folder inside each feature | Jest (`jest-expo`) |
| Web | `apps/web/e2e/<area>/*.spec.ts`; v2 specs in `e2e/next-ui/`. Unit specs are `lib/**/*.spec.ts` on `node:test`; prefer a shared package for testable logic | Playwright, `pnpm test:web:local` |

## Lint

- `packages/eslint-config` exports `base`, `react` and `node`. The BFF uses `node`, mobile uses
  `react`. Web and admin use `@welpco/eslint-config/next.mjs`. Packages and the design-system app lint with
  `--max-warnings=0`. Unused variables are allowed when prefixed with `_`.
- **Design rules.** The root `eslint.config.js` applies the seven `packages/eslint-plugin-design`
  rules to `packages/ui`, web, admin and the Storybook stories as warnings.
  `scripts/check-design-lint.mjs` turns them into a ratchet: the count per file and rule may not
  exceed `scripts/design-lint-baseline.json`, and new files start at zero. After removing
  findings, lower the baseline with `node scripts/check-design-lint.mjs --update`. Do not use
  `--update` to admit new findings. The design rules themselves: [design.md](design.md).

## Commits

Short conventional subject in lower case: `fix: …`, `chore: …`, `docs: …`. No co-author or tool
attribution lines.
