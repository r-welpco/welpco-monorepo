# Architecture

Setup and commands: [development.md](development.md). Code rules: [conventions.md](conventions.md).
Business rules: [domains/money.md](domains/money.md), [domains/other.md](domains/other.md).

## System overview

| Piece | Stack | Talks to |
|---|---|---|
| `apps/bff` | NestJS 12 on Express 5, TypeORM 1.x, Postgres | Postgres, Stripe, S3, Resend or SMTP, Twilio, Expo push, Google Maps, Certn, Turnstile |
| `apps/web` | Next.js 16 App Router, React 19, next-auth 5 (beta), next-intl 4 | BFF over HTTP (`NEXT_PUBLIC_API_URL`) |
| `apps/admin` | Next.js 16, next-auth 5 (beta) | BFF, mostly `/api/admin/*` |
| `apps/mobile` | Expo SDK 58, React Native, Expo Router | BFF; the web page `/embed/turnstile` in a WebView |
| `apps/design-system` | Storybook 11 | Renders `packages/ui` |

The BFF is the only backend and the only process that touches the database. Web, admin and mobile
are clients of its REST API. The web app's own route handlers are few (`apps/web/app/api`).

**Deployment.** No deployment configuration is checked in: no `vercel.json`, no `api/` function
entry, no Dockerfile, no deploy workflow (CI only runs the checks). The code
targets Vercel: `apps/bff/webpack.config.js` bundles the `@welpco/*` packages into `dist/main.js`
and the web app reads Vercel geo headers. The BFF entry is a normal server (`main.ts` calls
`app.listen`). See [operations.md](operations.md).

## Backend

Pitfalls and commands: [`apps/bff/CLAUDE.md`](../apps/bff/CLAUDE.md).

| Concern | What the code does (`apps/bff/src/main.ts`, `app.module.ts`) |
|---|---|
| Time zone | `process.env.TZ = 'UTC'` before anything else (`main.ts:15`) |
| Config | Global `ConfigModule`; reads `apps/bff/.env.local`, then `.env` (`app.module.ts:31`) |
| Prefix, body | Every route is under `/api` (`main.ts:97`). JSON limit 1 MB; raw body kept for webhook signatures |
| Headers, CORS | `helmet` with CSP off; origins from `CORS_ORIGINS`, else `FRONTEND_URL`, else local ports (`main.ts:21`) |
| Validation | Global `ValidationPipe`: `whitelist`, `forbidNonWhitelisted`, `transform` (`main.ts:100`) |
| Errors, logging | Global `HttpExceptionFilter` and `LoggingInterceptor` (redacts passwords, tokens, codes) in `src/common` |
| Swagger, health | `/api/docs` when `NODE_ENV` is not `production` (`main.ts:151`); `GET /api/health` pings the database |

**Guards are not global.** A route is public unless its controller or handler adds
`@UseGuards(JwtAuthGuard)`. The guards are listed under Authentication below.

**Rate limiting** is a custom guard, not `@nestjs/throttler`: `RateLimitGuard` with
`@RateLimit({ ttl, limit, keyGenerator })`, on the auth endpoints, the booking payment intent and
promo validation. Skipped when `NODE_ENV=test` or `DISABLE_RATE_LIMIT=true`; ten times looser in
development. Sign-up and register are keyed by `req.ip`, which is the visitor's address only
because `main.ts` trusts the proxy in front (`apps/bff/src/common/http/trust-proxy.ts`,
`TRUST_PROXY_HOPS`).

### Domains (`apps/bff/src/domains/`)

| Domain | Owns | Routes under `/api` |
|---|---|---|
| `booking` | Booking requests, state machine, pricing, recurring series, service receipts, reminders | `bookings`, `booking-series` |
| `communication` | One chat thread per booking, messages, inbox. Plain HTTP, no WebSockets | `bookings/:bookingId/chat`, `chat` |
| `content-management` | Service categories, questions, static content, FAQ, marketing phrases, holidays | `categories`, `questions`, `service-questions`, `static-content`, `faq-items`, `marketing-phrases` |
| `dispute` | Disputes, the other party's answer, evidence, resolutions, support tickets, reports about a user | `disputes`, `disputes/:id/response`, `bookings/:bookingId/dispute(s)`, `support-tickets`, `users/:id/report` |
| `geocode` | Google Maps geocoding, service-area map, outbound request pacing | `geocode` |
| `job-posting` | Customer job posts and welper applications (the "marketplace" screens) | `jobs` |
| `notification` | In-app notifications, preferences, fan-out to email, SMS and push, push devices | none; see `modules/notifications` |
| `payment` | Stripe payments, refunds, tax, Connect onboarding, payout batches and ledger, earnings | `payments`, `payment/connect`, `payment/earnings`, `webhooks/stripe` |
| `profile-management` | Customer and welper profiles, offerings, availability, favorites, handles, portfolio | `profiles/customer`, `profiles/welper`, `profiles/me`, `admin/portfolio-photos` |
| `promotions` | Promo codes and redemptions. Imported by booking, payment and admin, not by `AppModule` | `promotions` |
| `review` | Reviews of bookings | `bookings/:bookingId/review`, `welpers/:welperId/reviews` |
| `safety-verification` | Background checks (Certn, paid through Stripe), guardian consent | `verification/background-check`, `verification/guardian`, `webhooks/certn` |
| `service-discovery` | Welper search in Postgres (`ILIKE` with `pg_trgm`, `earth_distance`), public profiles | `search` |
| `user-management` | Accounts, auth, signup wizard, referrals, admin API, audit log, cache, email and SMS services | `referrals`, `admin` |

`src/modules/` holds thin controllers for flows that cut across domains; each has a small service
that calls domain services and owns no entities: `auth`, `users`, `profiles`, `content`,
`notifications` (also `/devices`), `uploads`. The `EventPublisherService` classes are no-ops.

### Database

- One Postgres database. `src/database/database.module.ts` is the only TypeORM registration and
  lists every entity in `allEntities`. `synchronize` is `false` (line 131): migrations only.
- Migrations live in `src/domains/<domain>/migrations/` (a few in `src/database/migrations/`).
  `run-migrations.ts` finds them by glob; `db-cli-options.ts` runs pending ones in timestamp
  order, each in its own transaction unless the class sets `transaction = false`.
- SSL turns on with `NODE_ENV=production`, `DB_SSL=true` or `PGSSLMODE=require`. Pool: 20
  connections in production, 5 otherwise. Entities extend `BaseEntity` (uuid `id`, timestamps).

### Scheduled jobs

`@Cron` methods (`ScheduleModule`, `app.module.ts:39`). They fire only while a BFF process runs.

| Job (under `src/domains`) | When | What it does |
|---|---|---|
| `booking/booking-reminder.service.ts:86` | Every 5 min | Push and in-app reminder to both sides one hour before an accepted booking. A conditional update on `reminderSentAt` makes it send once |
| `booking/booking-series.scheduler.ts:13` | Minute 20 of each hour | Keeps every recurring series booked 28 days ahead (`SERIES_HORIZON_DAYS`) |
| `payment/payment-capture.scheduler.ts:14` | Every 15 min | Deferred card authorizations, cancelling bookings whose authorization expired, reconciling stale payments and service receipts, retrying tax transactions. Rules: [domains/money.md](domains/money.md) |
| `booking/request-expiry.controller.ts` | Every 5 min | Expires unanswered direct requests and time-change proposals. On Vercel it runs through the `schedules` entry in `vercel.json` instead of `@Cron` |
| `notification/push/push-notification.service.ts:113` | Every 15 min | Reads Expo push receipts and deletes device tokens Expo reports as unregistered |
| `user-management/users/account-deletion.scheduler.ts:13` | Minute 50 of each hour | Erases the personal data of accounts deleted by their owner 30 days ago. Rules: [other domains](domains/other.md) |

### Integrations and in-memory state

| Concern | How |
|---|---|
| Email | `src/domains/user-management/email/email.service.ts`: Resend when `RESEND_API_KEY` is set, else SMTP (Mailpit locally). Templates in `packages/email` |
| SMS | `packages/sms`: Twilio when credentials are set, otherwise a stub that logs the message |
| Storage | S3 via `src/clients/s3`; MinIO locally (`S3_ENDPOINT`). Browsers upload with presigned URLs (`/uploads/presigned-url` and per-feature presign routes) |
| Push | Expo push service (`src/domains/notification/push/`). Devices register at `POST /api/devices`. `PUSH_NOTIFICATIONS_ENABLED=false` turns it off |
| Human check | Cloudflare Turnstile on signup, password reset and resend verification (`src/common/human-verification/`) |

PostgreSQL stores login lockouts, rate limits, reset grants and refresh revocations in
`auth_expirations`. Each API instance shares the same expiry windows. The search category cache
and pending push tickets still live in process memory.

## Authentication and authorization

| Topic | How it works |
|---|---|
| Accounts | The BFF issues and checks all tokens; clients store and forward them. `AccountType` is `Customer`, `Welper`, `Admin` or `Guardian` (`user-account.entity.ts:14`). Guardian accounts cannot sign in. Public sign-up creates customers and welpers; admins come from `pnpm create:admin` or from another admin, who must confirm with their own password; an admin cannot suspend or deactivate their own account |
| Sign-up | `POST /api/auth/signup/begin` creates a partial account, emails a 6-digit code and returns tokens plus wizard state. Steps post to `/api/auth/signup/step/*`; `GET /api/auth/signup/state` says what is left. Required: `selectRole`, `identity`, and `welperBio` for welpers (`signup-orchestrator.service.ts:171`). `POST /api/auth/signup/finish` sets `signupCompleted`. The rest is dashboard setup |
| Email verification | Code valid 24 hours, checked together with the email (`POST /api/auth/verify-email`). Unverified users can sign in; `EmailVerifiedGuard` blocks bookable actions |
| Login | `POST /api/auth/login`, bcrypt. Five failed attempts lock the email for 15 minutes (`account-lockout.service.ts`) |
| Tokens | Access token: `JWT_SECRET`, `JWT_EXPIRES_IN` (default 15 min). Refresh token: `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` (default 7 days). Payload: `sub`, `email`, `accountType`, `authVersion`, `sid` (one per sign-in, kept through refreshes) (`src/common/auth/jwt-module-options.factory.ts`) |
| Refresh, logout | `POST /api/auth/refresh` returns a new pair. `POST /api/auth/logout` revokes the presented refresh token and every other refresh token of the same sign-in (`sid`). A password change increments `authVersion`, which invalidates every earlier token |
| Per request | `JwtStrategy` (`src/common/auth/strategies/jwt.strategy.ts`) loads the account each time, rejects inactive accounts and stale `authVersion`, and sets `request.user` to `{ userId, email, accountType, effectiveRole, signupCompleted }` |
| Dual role | A welper can act as a customer by sending `X-Welpco-Role: customer`. The header only downgrades (`src/common/auth/effective-role.util.ts`). `RolesGuard` checks `effectiveRole` |

| Guard | File under `apps/bff/src` | Effect |
|---|---|---|
| `JwtAuthGuard` | `common/auth/guards/jwt-auth.guard.ts` | Requires a valid access token; `@Public()` opts a handler out |
| `RolesGuard` | `common/auth/guards/roles.guard.ts` | `@Roles('customer' \| 'welper' \| 'Admin')`, compared case-insensitively |
| `SignupCompletedGuard` | `common/auth/guards/signup-completed.guard.ts` | 403 `SIGNUP_COMPLETION_REQUIRED` until signup is finished; admins pass |
| `EmailVerifiedGuard` | `common/guards/email-verified.guard.ts` | 403 `EMAIL_VERIFICATION_REQUIRED`; apply after `JwtAuthGuard` |
| `RateLimitGuard` | `domains/user-management/auth/guards/rate-limit.guard.ts` | 429 past the `@RateLimit` limit |

**Web.** next-auth `5.0.0-beta.32`, one Credentials provider (`apps/web/lib/auth/providers.ts`)
that calls the BFF login or reuses the tokens from `signup/begin`. Sessions are JWT cookies
lasting 7 days. The `jwt` callback in `apps/web/lib/auth/config.ts` refreshes through the BFF
when the access token is within 5 minutes of expiry. The session exposes the access token to the
browser; the refresh token stays in the encrypted HttpOnly cookie. `apps/web/proxy.ts` sends
signed-out visitors of `/dashboard` to `/login?next=…` and unfinished signups to `/register`. The
role switch stores `roleMode` in the token; `lib/api/get-token.ts` sends it as `X-Welpco-Role`.

**Admin.** Same next-auth version; its provider rejects non-admin accounts and it has its own
refresh logic (`apps/admin/lib/auth/`). `apps/admin/proxy.ts` redirects to `/login` unless the
session is an active admin. The BFF `/api/admin/*` controllers require `@Roles(AccountType.ADMIN)`.

**Mobile.** Tokens are kept in SecureStore (`apps/mobile/src/auth/token-store.ts`).
`src/lib/api.ts` refreshes on a 401 and ends the session only when the BFF rejects the refresh
token. The acting role is stored per device (`src/auth/acting-role.ts`).

## Web

Read [`apps/web/CLAUDE.md`](../apps/web/CLAUDE.md) first. Design rules: [design.md](design.md).

| Path in `apps/web/app` | Purpose |
|---|---|
| `[locale]/(marketing)` | Public site: home, about, how it works, FAQ, blog, guides, contact, legal |
| `[locale]/(auth)` | Login, register wizard, password reset, verification, guardian consent |
| `[locale]/search`, `search` | Public welper search |
| `(dashboard)/dashboard` | Classic dashboard |
| `(dashboard-next)/next-ui/dashboard` | Redesigned dashboard ("v2") |
| `(receipt)/dashboard/bookings/[id]/receipt` | Payment receipt with its own layout |
| `w/[handle]`, `welper/[id]` | Public welper profile, with Open Graph images |
| `embed/turnstile`, `api`, `.well-known` | Human check page for the mobile app; route handlers; app-link files |

**Two dashboards.** Both are served at `/dashboard/...`. `lib/ui-version.ts` reads
`NEXT_PUBLIC_UI_V2` (`off`, `opt-in`, `on`; unset means `opt-in` in development and `off` in
production builds) and the `welpco_ui` cookie. When the result is v2 and the path is in
`NEXT_UI_ROUTES` (`lib/ui-version.ts:43`), `proxy.ts` rewrites the request to
`/next-ui/dashboard/...`. A direct hit on `/next-ui/...` is redirected to the public path. A route
missing from the list renders classic. v2 code is in `components/next/`.

**Unknown paths.** `proxy.ts` answers 404 for any top-level path it does not know. Add a new
top-level route to `OTHER_TOP_LEVEL_SEGMENTS` (`i18n/locale-routes.ts:57`) or the lists next to it.

**Data.** Client components use TanStack Query hooks in `lib/hooks/`, which call `lib/services/*`.
Those files re-export `@welpco/api-client/services/*` after `lib/api/client.ts` has set the base
URL and the token source. Query defaults are in `lib/providers/query-provider.tsx`.

**i18n.** next-intl, locales `en` (default) and `fr`, prefix `as-needed`: English has no prefix,
French is `/fr/...` (`i18n/routing.ts`). `proxy.ts` picks the locale: the `NEXT_LOCALE` cookie
first, then geo headers (Quebec and French-speaking countries get French). Only marketing, auth
and public search are under `[locale]`; dashboard layouts resolve the locale from the cookie and
load messages themselves. Classic strings are in `messages/{en,fr}.json`. v2 strings are one file
pair per screen in `messages/next/`, merged under the `next` namespace (`messages/next/index.ts`).

**Marketing and public profiles.** The marketing site is `app/[locale]/(marketing)` with
`components/features/marketing` and its own `tokens.css`. Blog posts are MDX in `content/blog`;
guides and legal texts are JSON in `content/`. `/w/[handle]` resolves the handle through
`GET /api/search/welpers/by-handle/:handle` and renders the same page as `/welper/[id]`.

## Admin

`apps/admin` is a separate Next.js app for staff, English only. Pages are in `app/(dashboard)`:
users, bookings, payments, payouts, disputes, support tickets, jobs, reviews, referrals, promo
codes, portfolio moderation, categories, questions, content, notifications, reports, audit logs,
settings. It uses `@welpco/ui` and its own fetch client (`lib/api/`), not `@welpco/api-client`.

## Mobile

Read [`apps/mobile/AGENTS.md`](../apps/mobile/AGENTS.md); roadmap in
[`docs/mobile-app-plan.md`](../docs/mobile-app-plan.md).

- **Routes** (`src/app`, Expo Router): `(app)/(tabs)` customer tabs, `(app)/(welper)` welper tabs,
  `(signup)` wizard, `guest/` browsing without an account. Screen logic is in `src/features/`.
- **Shared packages:** `@welpco/api-client`, `domain`, `validation`, `types`, `ui-native`.
- **Messages:** `use-intl`. `scripts/sync-mobile-messages.mjs` copies the `SHARED_NAMESPACES` from
  `apps/web/messages/{en,fr}.json` to `src/i18n/messages/web/` (generated, never edited).
  Mobile-only strings are in `src/i18n/messages/mobile/`.
- **Push:** `src/push/push.ts` gets an Expo push token and registers it with `POST /api/devices`.
- **Builds:** `eas.json` profiles `development`, `staging` and `production` set `APP_VARIANT`,
  which `app.config.ts` maps to the app name, bundle id and URL scheme.

## Shared packages

| Package | What it is | Used by |
|---|---|---|
| `packages/api-client` | Typed fetch client, error codes and one service file per BFF area. Imported as source, no build | web, mobile |
| `packages/domain` | Pure business rules: pricing, booking status, readiness, dispute window, setup checklists, money and time | web, mobile |
| `packages/validation` | Zod schema factories and constants that mirror BFF DTO rules | web, mobile |
| `packages/types` | Shared TypeScript types (`src/domain`, `src/api`, `src/events`) | web, mobile, api-client |
| `packages/ui` | Radix Themes components, composed `platform/` components, tokens. Built to `dist` | web, admin, design-system |
| `packages/ui-native` | React Native component kit and theme | mobile |
| `packages/database` | `BaseEntity`. Its TypeORM helper module is not used by the BFF. Built to `dist` | bff |
| `packages/email` | Email templates, Resend and SMTP transport. Built to `dist` | bff, web contact form |
| `packages/sms` | SMS templates (en, fr), E.164 helper, Twilio and stub transport. Built to `dist` | bff |
| `packages/eslint-config` | Flat configs `base`, `react`, `node` | bff, mobile, packages |
| `packages/eslint-plugin-design` | Seven design lint rules, applied by the root `eslint.config.js` | web, admin, ui, design-system |
