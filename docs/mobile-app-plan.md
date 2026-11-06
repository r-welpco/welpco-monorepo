# Mobile App Plan

Status: Draft for review. No implementation is included with this document.

## Goals

- Ship one iOS + Android app for customers **and** welpers, built from the
  existing TypeScript monorepo and the existing BFF.
- Cover the day-to-day loops that belong on a phone: find and book a welper,
  accept and run a job (check-in → check-out → receipt), message, get notified.
- Reuse API contracts, validation, and business rules from the web app instead
  of re-implementing them.
- Pass App Store and Google Play review the first time.

## Non-goals (v1)

- Admin console (`apps/admin` stays web-only).
- Marketing, blog, guides, and legal pages (link out to the website).
- Real-time chat over WebSockets (push + refetch is enough for v1; see BFF-4).
- Offline-first data sync.

## Recommended stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Expo (React Native, TypeScript)**, managed workflow + dev builds | Same language, React, and tooling as `apps/web` |
| Navigation | Expo Router | File-based, like the Next.js App Router. Universal links map to routes. |
| Server state | `@tanstack/react-query` | Same as web. Keep the web's polling intervals (notifications: 30s) at first. |
| Client state | `zustand` | Same as web (`apps/web/stores`) |
| Forms + validation | `react-hook-form` + `zod` | Share schemas from a common package |
| i18n | `use-intl` (next-intl's core) reading `apps/web/messages/{en,fr}.json` | Same keys and ICU format. The device locale picks `en` or `fr`. |
| Secure storage | `expo-secure-store` | Access + refresh tokens |
| Payments | `@stripe/stripe-react-native` | SetupIntent card saving and SCA for `/bookings/:id/payment-intent` |
| Hosted flows | `expo-web-browser` (auth session) | Stripe Connect onboarding and background-check Checkout |
| Maps / location | `react-native-maps`, `expo-location` | Service areas and job locations |
| Camera / files | `expo-image-picker`, `expo-document-picker` | Receipt evidence, dispute evidence, avatars, portfolio |
| Push | `expo-notifications` + Expo Push Service | Can move to direct FCM/APNs later without changing the app |
| Styling | `react-native-unistyles` with theme values from `@radix-ui/colors` | The web uses Radix Themes, not Tailwind, so Radix color scales keep both platforms visually aligned |
| Build / release | EAS Build, EAS Submit, EAS Update (OTA) | `development`, `staging`, and `production` profiles |
| Crash + errors | Sentry (`@sentry/react-native`) | Nothing exists today. It's worth adding to web and BFF at the same time. |
| E2E tests | Maestro | YAML flows that run in CI on EAS |
| Unit tests | Jest + React Native Testing Library | |

### Alternatives rejected

- **Flutter**: shares no code with the TS/zod/BFF stack and adds a second language.
- **Native Swift + Kotlin**: two codebases. The UX gain isn't worth it for a
  marketplace app.
- **Capacitor wrapping `apps/web`**: the web app relies on SSR and NextAuth
  cookies (`apps/web/lib/api/get-token.ts`), so it doesn't wrap cleanly. It
  would also feel like a website and risks rejection under App Store guideline 4.2.

## One app, both roles

The BFF already supports **dual-role accounts**. The web client sends
`X-Welpco-Role` on every request, and the BFF honors only the welper→customer
downgrade (`apps/web/lib/api/client.ts`). The mobile app should copy this:

- One binary with two tab layouts (customer and welper) and a role switcher in
  the profile tab.
- The acting role is kept in `zustand` and persisted. The API client sends it on
  every request.

## Repository layout

```
apps/
  mobile/                 # new: Expo app (Expo Router, app.config.ts, eas.json)
packages/
  api-client/             # new: extracted from apps/web/lib/api + lib/services
  types/                  # existing: grows with types moved from apps/web/types
  i18n/                   # new (optional): messages moved from apps/web/messages
  ui-native/              # new: native component kit following ui-ux-bible.md
```

### `@welpco/api-client` (key enabler)

The service modules in `apps/web/lib/services/*` (bookings, payments, chat,
notifications, signup, profiles, uploads, and others) don't import Next.js
directly. They depend on `apps/web/lib/api/client.ts`, which reads the token from
the NextAuth session through `getAuthContext()`.

Plan:

1. Move `client.ts` (including `ApiClientError`, `EmailVerificationRequiredError`,
   and the other error classes) into `packages/api-client`, with an injected
   `AuthProvider { getToken(); getActingRole(); onUnauthorized() }`.
2. Move the service modules and `apps/web/types/index.ts` API types
   alongside it.
3. Web supplies a NextAuth-backed provider. Mobile supplies a SecureStore-backed
   provider with refresh-token rotation (`POST /api/auth/refresh`).
4. Move portable business logic too: `lib/booking/booking-pricing.ts`,
   `customer-booking-readiness.ts`, `dispute-report-window.ts`, and
   `lib/validations/*`.

This refactor is useful even without mobile, since it removes duplication
between `web` and `admin`. It ships first, as its own PR, with web behavior
unchanged.

### `@welpco/ui-native`

`@welpco/ui` is built on Radix Themes and the DOM, so it can't run on native.
`packages/ui/src/tokens.ts` holds Radix scale *names*, not values. The native kit:

- Reads color values from `@radix-ui/colors` and the same accent and gray scales
  the web theme uses.
- Implements the primitives screens need: Button, IconButton, TextField,
  TextArea, Select (as a bottom sheet), Card, Badge, Avatar, Callout, Dialog
  (as a modal or sheet), OTP field, and Skeleton.
- Follows `packages/ui/ui-ux-bible.md` and `PLATFORM-UX.md`. Mobile-specific
  rules (touch targets of at least 44pt, sheets instead of dropdowns, safe areas)
  get added to `PLATFORM-UX.md`.
- Gets a native Storybook later if needed. Expo's dev client is enough at first.

## Authentication on mobile

The BFF auth is already token-based and fits mobile without changes to its core:

- `POST /api/auth/login` returns `{ accessToken, refreshToken, user }`. Store both
  in SecureStore. The access token lasts 15 minutes and the refresh token 7 days.
- On a 401, the client calls `POST /api/auth/refresh` once (single-flight), then
  retries. If refresh fails, it clears storage and goes to login.
- The stepwise signup (`/api/auth/signup/begin`, `/state`, `/step/*`, `/finish`)
  maps cleanly to native screens.
- Optional: Face ID / fingerprint unlock (`expo-local-authentication`) to open the
  app without re-entering the password.
- 7-day refresh tokens mean mobile users get logged out weekly. Consider a
  longer refresh TTL for mobile clients (BFF-6).

## Scope by release

### Release 1 (MVP)

**Shared**
- Login, stepwise signup (customer and welper steps), email verification, and
  password reset.
- Notifications inbox with unread badge, and notification preferences
  (including the new push channel).
- Chat inbox and booking threads.
- Profile, settings, role switch, logout, and account deletion.
- English/French with device-locale detection.

**Customer**
- Search and service discovery (map + list), welper profile, and `/w/[handle]`
  share links opening in the app.
- Book a service (questions, time slot, address), save a card (SetupIntent),
  and handle SCA (`/bookings/:id/payment-intent`).
- Bookings list and detail, cancel, view receipt, and leave a review.
- Report a problem (dispute) with photo evidence.

**Welper**
- Incoming requests: accept and decline. Push on every new request.
- Today's jobs: check in, check out, and submit the service receipt with photo
  evidence.
- Availability calendar and exceptions (read and edit).
- Payout setup through Stripe Connect (`/payment/connect/account-link` in
  an in-app browser) and Connect status.

### Release 2

- Marketplace: customers post jobs and welpers browse and apply.
- Offering management, portfolio, and profile editing parity with web.
- Background-check purchase (see compliance note) and status.
- Favorites, promo codes, and referrals/share.
- Earnings view (payout ledger summary).

### Stays on the web (linked out)

- Guardian consent review (`/guardian/review`). This is a public, token-based
  page for the guardian, who isn't a Welpco user.
- Marketing, blog, guides, and legal pages.
- Admin.

## BFF changes

| # | Change | Size | Notes |
|---|---|---|---|
| BFF-1 | **Human verification for mobile.** Turnstile is required on `signup/begin`, `register`, `reset-password`, and `resend-verification-email` (`apps/bff/src/common/human-verification/human-verification.service.ts`). | M | Add a second verifier: Apple App Attest on iOS and Play Integrity on Android, selected by a header such as `X-Welpco-Client: ios\|android`. Fallback: Turnstile in a WebView. |
| BFF-2 | **Push notifications.** Add a `push` value to `NotificationChannel`, a `device_tokens` table (userId, token, platform, locale, lastSeenAt), `POST/DELETE /api/devices`, and a `PushNotificationService` beside the email and SMS services. Add per-category push preferences. | M | Prune invalid tokens from Expo push receipts. |
| BFF-3 | **Deep link targets.** Email links (verification, reset, booking, and messages) must use HTTPS URLs that work as universal links / app links. Host `apple-app-site-association` and `assetlinks.json` from `apps/web/public/.well-known/`. | S | Web keeps handling the same URLs when the app isn't installed. |
| BFF-4 | **Chat freshness.** Messaging is REST/polling only. Send a silent or visible push on new messages so the app refetches the thread. | S | A WebSocket/SSE gateway can wait until it's actually needed. |
| BFF-5 | **CORS / client identification.** Native requests don't send an `Origin`, so check `allowedOrigins` in `apps/bff/src/main.ts` doesn't reject them. Add a `User-Agent`/`X-Welpco-Client` header with the app version. | S | Also enables a minimum-version check (`426 Upgrade Required` → force-update screen). |
| BFF-6 | **Mobile session length.** Consider a longer refresh TTL and per-device refresh-token revocation for mobile. | S | Keep `authVersion` revocation working. |
| BFF-7 | **Account deletion.** `DELETE /users/me` currently *deactivates* the account (`users.controller.ts`). Apple requires actual deletion to be available from inside the app. | M | Define deletion and anonymization rules that respect payment, tax, and dispute record retention. Legal/product decision. |
| BFF-8 | **Stripe mobile return URLs.** Connect account links and background-check Checkout need return and refresh URLs that bring users back to the app (universal link or `welpco://`). | S | |

## Store and compliance

- **Payments.** Bookings are real-world services, so Stripe is allowed and Apple
  IAP doesn't apply (guideline 3.1.3(e) and Google's equivalent). Background-check
  fees pay for a third-party service delivered outside the app and should fall
  under the same rule. Plan the copy carefully, and if review pushes back, move
  that purchase to the website.
- **Minors.** Minor welpers exist (guardian consent). Check the age rating, data
  collection disclosures, and whether Google Play's Families policy applies.
  Product/legal needs to confirm this before submission.
- **Account deletion** (BFF-7) is a hard requirement on both stores.
- **Permissions.** Location (search and service area), camera and photos
  (evidence, avatar), and notifications. Write clear purpose strings in
  English and French.
- **Privacy labels.** Apple App Privacy and Google Data Safety need to list
  Stripe, Sentry, Certn (through the BFF), and analytics.
- **Review account.** Give Apple and Google a demo customer account and a demo
  welper account on production or a staging build.

## Environments and release

- EAS build profiles: `development` (dev client, local BFF over LAN),
  `staging` (staging BFF, internal distribution / TestFlight), and `production`.
- `EXPO_PUBLIC_API_URL` set per profile.
- EAS Update channels per profile, for JS-only fixes without store review.
  Native changes require a new build.
- CI: type-check, lint, and Jest in the existing Turbo pipeline. Maestro E2E on
  EAS for login, booking, and check-in/out flows.
- Versioning: `runtimeVersion` policy `appVersion`, with the BFF minimum
  version check (BFF-5) to force updates.

## Phases

| Phase | Work | Depends on |
|---|---|---|
| 0. Foundations | Extract `@welpco/api-client` (web unchanged). Scaffold `apps/mobile` with Expo Router, check Metro resolves pnpm workspace packages, set up EAS profiles and Sentry. Set up the `ui-native` primitives and theme. | — |
| 1. Auth | Login, refresh, signup steps, verification, reset. BFF-1, BFF-5, BFF-6. | 0 |
| 2. Customer core | Search, profile, booking, card + SCA, bookings, receipt, review, dispute | 1 |
| 3. Welper core | Requests, accept/decline, check-in/out, receipt + evidence, availability, Connect payout setup. BFF-8. | 1 |
| 4. Engagement | Push (BFF-2), chat + push refresh (BFF-4), deep links (BFF-3), notification preferences | 1 |
| 5. Store readiness | Account deletion (BFF-7), privacy labels, permission copy, review accounts, store listings (EN/FR), TestFlight + Play internal testing | 2–4 |
| 6. Release 2 | Marketplace, offerings, portfolio, background check, earnings | 5 |

Phases 2, 3, and 4 can run in parallel once auth is done. Release 1 ships both
roles together, so store readiness (phase 5) waits for all three.

## Open questions

1. ~~**Release 1 priority.**~~ **Decided:** customer and welper flows launch
   together in Release 1. Phases 2 (customer core) and 3 (welper core) both
   have to finish before store submission.
2. **Check-in verification.** Should check-in/out record GPS location or a
   customer confirmation? Nothing like this exists in the BFF today. It would
   strengthen disputes but has privacy implications.
3. **Account deletion vs. retention.** What has to be kept for tax, payout, and
   dispute purposes when a user deletes their account?
4. **Minimum OS versions.** Proposal: the minimum versions supported by the
   current Expo SDK.
5. **Analytics.** The web uses Vercel Analytics, which doesn't work on mobile.
   Which product analytics tool should the app use, if any?
6. **Brand assets.** Who provides the app icon, splash screen, and store
   screenshots, and is there a Figma source?
