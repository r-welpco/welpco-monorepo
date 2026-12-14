# Mobile Phase 1: Authentication

Status: Approved 2026-11-06 (D1 and D5 confirmed). Phases 1a–1c implemented on `feat/mobile-phase-1`; the BFF security fixes (S1–S3) are still open.

Builds on Phase 0 (`feat/mobile-phase-0`): `@welpco/api-client`, `apps/mobile`, `@welpco/ui-native`. Parent plan: [mobile-app-plan.md](mobile-app-plan.md).

## Goal

A new user can create a Welpco account on the phone as a customer or a welper, verify their email, and reach the signed-in app. An existing user can recover a forgotten password. Everything is in English and French.

## What the code says

These findings come from the current BFF and web code. They shape the plan, and some differ from what the parent plan assumed.

- **The signup wizard is short.** It is server-driven: `GET /api/auth/signup/state` returns `nextStep` and `requiredSteps`.
  - Customer: email and password, then role, then identity.
  - Welper: the same three screens, then bio.
  - Everything else (service area, offerings, availability, photo, address, card, payout, background check) is a checklist on the dashboard *after* signup. That work belongs to Phases 2 and 3.
- **`signup/begin` returns a normal token pair.** Every step authenticates with it.
- **`select-role` revokes the begin tokens.** It bumps `authVersion` and returns new tokens. The client must swap them in, or every later call fails with 401.
- **Email verification is a 6-digit code.** The email link only pre-fills the email on the web page. No deep link is needed to verify.
  - `POST /auth/verify-email` takes `{ email, token }` without auth.
  - Resend requires a JWT plus Turnstile.
- **Password reset is a link** to `FRONTEND_URL[/fr]/reset-password?token=…&email=…`. The UUID token lives 15 minutes, and the reset revokes every session.
- **Turnstile is required in production** on `signup/begin`, `reset-password` and `resend-verification-email`.
  - The BFF checks the token's `action` but not its `hostname`. A widget hosted on the web domain and shown inside the app produces tokens the BFF already accepts.
  - The honeypot field is `website`.
- **Sessions are stateless JWTs.** `POST /auth/refresh` returns a *new* 7-day refresh token each time, so the 7 days slide with use. Only users idle for more than 7 days have to sign in again. The parent plan's BFF-6 concern is smaller than assumed.
- **Minors.** The BFF blocks every under-18 signup at the identity step (`MINOR_SIGNUP_UNAVAILABLE` for welpers). Phase 1 needs no minor flow, only the error message.
- **Copy.** `auth.*` in `apps/web/messages/{en,fr}.json` has 508 keys, with no plurals, no rich text, and simple `{var}` placeholders.
- **Validation.** The web signup forms build their zod schemas inside the Radix UI components, so mobile can't import them. The old `apps/web/lib/validations/auth.ts` schemas are mostly unused and don't match the wizard.
- **Password rules differ.** Signup accepts 8–128 characters. Reset requires the strong-password regex.

## Prerequisite: BFF security fixes (separate PR from `main`)

These bugs affect the **web app in production today** as well as mobile. I checked each one against the code and the running local BFF.

| # | Issue | Fix |
|---|---|---|
| S1 | `POST /auth/signup/begin` with the email of an **unfinished** signup returns that account's tokens **without checking the password** (`signup-orchestrator.service.ts` resume branch). | Compare the password with bcrypt. On mismatch, return the same 409 `ACCOUNT_EXISTS` a completed account gets. |
| S2 | `GET /api/users/me` and `POST /auth/signup/finish` return the raw `UserAccount` entity. That includes **`passwordHash`**, `authVersion`, Stripe IDs and admin status fields. Confirmed: `passwordHash` is present in the live local response. | Return an explicit response DTO (allow-list). Web reads only `emailVerified` and `signupCompleted`, so it is unaffected. |
| S3 | The duplicate `domains/user-management/auth` controller is mounted, despite `registerController: false`. Confirmed: `POST /api/auth/resend-verification` responds and sends email **without Turnstile or a rate limit**. | Stop mounting the domain controllers, or remove the duplicate routes. Keep `/auth/session` only if something uses it. |

Found along the way, not auth: Stripe Connect and background-check return URLs are built as `…?tab=payout?connect=return` (two `?`). The `connect`, `payment` and `session_id` params never parse on return. This matters in Phase 3, when mobile handles the same returns.

The mobile app can be built in parallel, but **it shouldn't ship to testers until S1 and S2 are in.** The mobile session restore calls `/users/me`.

## Scope

**In:**
- Sign up as customer or welper (begin, role, identity, bio, finish), including resuming an unfinished signup.
- Email verification by code, plus resend.
- Forgot password.
- Login polish: "Forgot password?" and "Create account" links, and an "Account already exists" path.
- English/French with device-locale detection.
- Human verification (Turnstile).

**Out (later phases):**
- Post-signup setup tasks (Phases 2 and 3).
- Opening email links in the app via universal links (Phase 4).
- App Attest and Play Integrity, minimum-version enforcement, and account deletion (Phase 5).
- Sign in with Apple or Google (not offered on web either).

## Decisions

Each decision has a recommendation, and alternatives where they're real. D1 and D5 were confirmed on 2026-11-06. The others follow from the code.

**D1. Human verification on mobile: Turnstile in a WebView.** *(Approved.)*
- A small web page, `/embed/turnstile?action=…&lang=…`, renders the existing `TurnstileWidget` and posts the token to the app through `window.ReactNativeWebView.postMessage`.
- The app shows it in a modal sheet and gets back a token for the exact action. Turnstile's managed mode usually completes without user interaction.
- No BFF change: the action matches, and the hostname isn't checked.
- Works in the iOS Simulator, the Android emulator and Expo Go.
- Alternative: device attestation (`@expo/app-integrity`, Expo's official SDK 58 module for App Attest and Play Integrity). I deferred this to Phase 5 because:
  - App Attest doesn't run in the iOS Simulator.
  - Play Integrity needs the Play Console and Google Cloud setup.
  - Both need new server-side verification code.
- Not acceptable: skipping verification for requests that claim to be mobile. A header is trivial to fake.

**D2. Password reset: request it in the app, finish it on the web page that already exists.**
- The email link opens `/reset-password` in the browser. After resetting, the user returns to the app and signs in.
- The app shows clear "check your email" copy.
- Opening the link inside the app needs universal links (associated domains, `apple-app-site-association`), which ships with the other deep links in Phase 4.

**D3. Email verification is not a gate** (same as web).
- After finishing signup, the app goes straight to the code screen. "Later" is allowed.
- The home screen shows a "Verify your email" banner until verification is done.
- Product endpoints that need verification already return 403 `EMAIL_VERIFICATION_REQUIRED`. The client maps that to the code screen.

**D4. No BFF change for session length.** The 7-day refresh window slides with use (see findings). Refresh-token rotation with reuse detection is a Phase 5 hardening item.

**D5. Translations: one source of truth, without moving web's files.** *(Approved: sync script.)*
- **Chosen:** `scripts/sync-mobile-messages.mjs` copies the namespaces mobile uses from `apps/web/messages/{en,fr}.json` into `apps/mobile/src/i18n/messages/`. Mobile-only strings live under a separate `mobile` key in its own file.
  - `--check` mode fails if the copies drift. It runs in the pre-commit hook and in CI.
  - Web is untouched.
- **Alternative:** move the message files into a `packages/i18n` package that web and mobile both import.
  - Cleaner long term.
  - But it touches web's next-intl config and about 7 files that import message JSON, so it carries web regression risk.
- Runtime: `use-intl` (next-intl's framework-agnostic core). Locale comes from the device through `expo-localization`: `fr*` gives French, anything else English. It is sent as `preferredLocale` on login, begin and reset, as web does.

**D6. Shared validation in a new `@welpco/validation` package.**
- Zod schema factories that mirror the BFF DTO rules:
  - email
  - signup password (8–128)
  - names (≤80)
  - phone (libphonenumber-js, E.164)
  - date of birth with an 18+ check
  - bio (20–600)
  - 6-digit code
  - strong password
- Each factory takes translated messages. Mobile uses it now. Moving web's components onto it is a follow-up, not part of this phase.

**D7. Navigation is driven by `signupState.nextStep`**, as on web:
- Signed out: the `(auth)` stack (login, sign up, forgot password).
- Signed in with signup unfinished: the `(signup)` stack, opened at `nextStep`. Back can return to earlier steps; the role can change until identity is done.
- Signed in with signup finished: `(app)`.
- An `INCOMPLETE_SIGNUP` response routes to its `nextStep`.

## Change list

### Web (`apps/web`)
- **`app/embed/turnstile/page.tsx`** and a bare `layout.tsx` (no site chrome, `noindex`). The page:
  - reads `action` and `lang` from the query
  - renders `TurnstileWidget`
  - posts `{ type: "turnstile", token }` or `{ type: "turnstile-error" }` to `window.ReactNativeWebView`
- **`proxy.ts`:** treat `/embed/*` as a public route, skipping auth and locale redirects. It's also left out of sitemaps.
- No other web changes.

### Packages
- **`@welpco/validation` (new):** the schema factories from D6 and their tests (Vitest, pure functions). Depends on `zod` (same major as web) and `libphonenumber-js`.
- **`@welpco/api-client`:**
  - Reuse `packages/api-client/src/services/signup-service.ts`: begin, state, steps, finish, verify, resend.
  - Add typed error-code helpers: `ACCOUNT_EXISTS`, `ROLE_LOCKED`, `MINOR_SIGNUP_UNAVAILABLE`, `INCOMPLETE_SIGNUP` (with `missingFields`/`nextStep`), `MARKETPLACE_DESCRIPTION_POLICY_VIOLATION`, `EMAIL_VERIFICATION_REQUIRED`.
  - Make sure `beginSignup` and `completeSelectRoleStep` expose the returned tokens.
- **`@welpco/ui-native`**, new components:
  - `PasswordField`: show/hide toggle and a strength hint.
  - `CodeInput`: 6 cells, paste, iOS `oneTimeCode` autofill, Android SMS/email autofill hint.
  - `PhoneField`: country picker (CA default, plus web's list) and national number, giving E.164.
  - `DateField`: native date picker via `@react-native-community/datetimepicker`.
  - `Checkbox`: label with inline links.
  - `ChoiceCard`: role selection, behaves as a radio group.
  - `TextArea`: character counter.
  - `StepHeader`: "Step X of Y" and Back.
  - `TextLink`.
  - `Sheet`: modal sheet, used for the Turnstile view.

### Mobile (`apps/mobile`)
- **New dependencies** (all via `expo install`): `react-native-webview`, `expo-localization`, `@react-native-community/datetimepicker`, `use-intl`, `@tanstack/react-query`. The query client is introduced now for mutations.
- **`src/i18n/`:** provider, device-locale detection, synced messages, and a `mobile` namespace for app-only strings.
- **`src/human-check/`:** `useHumanCheck(action)` opens the Turnstile sheet and resolves a token. The web URL is `EXPO_PUBLIC_WEB_URL`; in development it defaults to the Metro host on port 8081. It also adds the empty `website` honeypot field to requests.
- **`src/auth/`:**
  - the auth context tracks `signupState`
  - `beginSignup` stores the begin tokens
  - select-role swaps in its new tokens
  - `finishSignup` refreshes the account
  - the 403 `EMAIL_VERIFICATION_REQUIRED` mapping
- **Routes:**
  - `(auth)/login`: adds links and banners ("Password reset — sign in with your new password", "Account exists — sign in").
  - `(auth)/sign-up`: email, password and human check.
  - `(auth)/forgot-password`: email and human check, then a "check your email" state.
  - `(signup)/role`, `(signup)/identity`, `(signup)/bio`, `(signup)/finish`.
  - `verify-email`: code entry and resend with human check.
  - `(app)/index`: adds the "Verify your email" banner.
- **Tests:** add `jest-expo` and React Native Testing Library to cover the auth reducer and routing (resume at `nextStep`, token swap after select-role, `INCOMPLETE_SIGNUP` re-route) and the screens' validation. Maestro end-to-end flows are set up in Phase 5 with CI.

### BFF
No changes for Phase 1 beyond the prerequisite fixes S1–S3.

## Verification

- **Local Turnstile:** use Cloudflare's documented test site key and secret, which always pass, in local `.env` files only. Production keys are unchanged.
- **Simulator, customer path:** sign up, role, identity, finish, read the verification code from Mailpit (`localhost:8025`), enter it, and reach home.
- **Simulator, welper path:**
  - adds the bio step
  - an under-18 date of birth shows the "coming soon" message
  - a bio that breaks the marketplace policy shows the BFF's message
- **Resume:** kill the app mid-signup, reopen it, and land on `nextStep`. Signing in to an unfinished account also resumes.
- **Forgot password:** request in the app, open the Mailpit link in the browser, reset on web, then sign in on the phone with the new password.
- **Both locales:** run the flows in English and French, and in light and dark mode.
- **Web regression:** the embed page in the browser, plus web `type-check`, `lint` and `build`.

## Suggested PR sequence

1. **Security fixes S1–S3**: BFF only, from `main`, independent of the mobile branch.
2. **Phase 1a**: `@welpco/validation`, the message sync script, the web embed page.
3. **Phase 1b**: `@welpco/ui-native` additions.
4. **Phase 1c**: mobile flows, i18n and tests.

## Open questions

1. ~~D1~~: approved (Turnstile in a WebView; device attestation in Phase 5).
2. ~~D5~~: approved (sync script; web untouched).
3. **Security fixes S1–S3:** fix now in their own PR from `main`, ahead of Phase 1?
4. **Rate limits behind a proxy:** `signup/begin` and `register` allow 5 per hour **per IP**, and `trust proxy` isn't set. Behind a load balancer every user may share one IP bucket; on cellular, many users sit behind carrier NAT. Where is the BFF deployed, and what does it sit behind? This decides whether to set `trust proxy` and how to key that limit.
5. **Password policy:** signup accepts any 8–128 characters, but reset requires a strong password. Should signup require the strong rule too (BFF and web)? Phase 1 follows the BFF as it is.
