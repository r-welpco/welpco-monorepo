# Mobile Phase 5 plan: store readiness

Status: **proposed, awaiting approval**. Nothing in this document is built yet.

## Goal

Get the app from "works on a simulator" to "installable by testers through
TestFlight and Play internal testing, and acceptable to store review".

That means three things: the features the stores require, the release
machinery (builds, updates, crash reports, tests), and the store paperwork.

## What the code says today

- **Account deletion is deactivation only.** `DELETE /api/users/me` sets the
  account to Deactivated and signs it out everywhere. It erases nothing, and
  it does not check for bookings in progress, open disputes or unpaid
  payouts. The web settings page already calls it; the mobile app has no
  entry for it.
- **No version check.** The BFF has no minimum-version endpoint and the app
  sends no version with its requests, so an old build can never be told to
  update.
- **Refresh tokens are not tracked.** A refresh returns a new pair but the old
  token keeps working until it expires. Sign-out revokes one token through an
  in-memory list that is lost on restart.
- **Over-the-air updates are half configured.** `eas.json` names channels,
  but `expo-updates` is not installed.
- **Crash reporting is wired but off.** It needs a Sentry project.
- **Push and app links are built but unproven on a real device.** They need
  an EAS project, an APNs key, FCM credentials and signed builds.
- **Android has never been run.**
- **No CI.** Nothing runs type-check, lint or tests automatically.
- **Tests:** 318 unit tests on the mobile app; no end-to-end flows.

## Decisions

**S-D1. Account deletion becomes a real deletion, in two steps.**
- *Blocked while there is unfinished business:* a booking that is accepted or
  in progress, an open dispute, or a payout not yet transferred. The screen
  says what is in the way.
- *Step 1, immediately:* account deactivated, signed out everywhere, hidden
  from search, push devices removed. This is what exists today plus the
  checks.
- *Step 2, after 30 days:* a daily job erases personal data: name, phone,
  address, birth date, bio, photos, saved card (detached in Stripe). The
  email is replaced with a placeholder so the address can register again.
- *Kept:* bookings, payments, receipts, payout ledger and disputes, attached
  to the now-anonymous account, because tax and dispute records must be kept.
- During the 30 days support can restore the account; the user cannot do it
  alone.
- Same endpoint for web and mobile, so the web gets the same behaviour.
- **Needs your call:** the 30-day window, and confirmation from your
  accountant or lawyer of what must be kept and for how long.

**S-D2. Minimum version check.**
- New public `GET /api/app/config` returning the minimum and latest version
  per platform and the store links, read from environment variables.
- The app checks at launch and when it returns to the foreground. Below the
  minimum, it shows a blocking "Update required" screen with a store button.
  Below the latest, nothing happens (no nagging).
- Every request also carries the app version and platform, for logs.

**S-D3. Refresh-token rotation with reuse detection.**
- New `auth_sessions` table: one row per signed-in device. Each refresh
  replaces the token; the previous one stops working.
- If a replaced token is used again, the whole session is revoked: that is
  the sign of a copied token.
- Sign-out revokes the session row, replacing the in-memory list.
- A 10-second grace window covers two refreshes racing each other.
- **Risk:** the web app refreshes from several tabs and from the server at
  once, which can look like reuse. Reuse detection is therefore enforced for
  mobile sessions first and only logged for web sessions, until the logs show
  it is safe.
- Needs a database migration.

**S-D4. Device attestation is deferred to after launch.** App Attest and Play
Integrity are not required by the stores, need server-side verification with
Apple and Google, and sign-up is already gated by the human check. I
recommend revisiting once there is real abuse to measure. **Needs your call.**

**S-D5. Over-the-air updates on.** Install `expo-updates`, one channel per
build profile, runtime version tied to the app version. JS-only fixes then
ship without store review; native changes still need a new build.

**S-D6. Crash reporting on.** Sentry enabled for staging and production with
source maps. Only the account id is attached to reports, never email, name or
address.

**S-D7. Android pass.** Build the development client for Android, walk every
flow on an emulator, and fix what breaks: keyboard, back button, edge-to-edge
layout, notification channel, the Stripe payment sheet.

**S-D8. End-to-end smoke tests with Maestro, three flows.** Sign in; customer
books and pays; welper accepts, checks in and finishes. Run locally against
the local BFF and database. Running them in the cloud comes later.

**S-D9. CI on pull requests.** A GitHub Actions workflow running type-check,
lint, unit tests and the BFF e2e suite (with a Postgres service). Playwright
and Maestro are left out of CI for now because they need running apps.

**S-D10. Store paperwork is drafted in the repo, entered by you.**
- Data inventory for Apple's privacy labels and Google's Data Safety form:
  what is collected, why, and which third parties receive it (Stripe, Sentry,
  Expo push, Certn through the BFF).
- Permission wording reviewed in English and French, iOS and Android.
- Store listing copy in English and French: name, subtitle, description,
  keywords, what's new.
- Review notes and two demo accounts (one customer, one welper) with a
  script that creates them on staging.
- A public "delete your account" web page, which Google Play requires as a
  link in the listing.
- Screenshots come last, from the signed builds.

## What I need from you

These cannot be done from this machine:

| Item | Needed for |
|---|---|
| Apple Developer account and team ID | Builds, TestFlight, app links |
| App Store Connect app record | TestFlight |
| Google Play Console account and app | Play internal testing |
| Expo account and EAS project ID | Builds, push tokens, updates |
| APNs key | Push on iOS |
| Firebase project and `google-services.json` | Push on Android |
| Sentry project (org, project, DSN) | Crash reporting |
| Production and staging API and web addresses | Build configuration |
| Support email and contact for the listings | Store listings |
| Legal answers: data retention, minor welpers, age rating | Deletion, listings |

## Order of work

**5a. Code that needs no accounts.**
1. Account deletion: BFF checks, erasure job, migration, mobile screen, web
   copy update, tests.
2. Minimum version: BFF endpoint, app check and screen, version headers.
3. Refresh-token rotation: table, migration, BFF logic, tests.
4. Over-the-air updates and Sentry wiring (inactive until credentials exist).
5. CI workflow.
6. Maestro flows.
7. Android pass on an emulator (needs Android Studio on this machine).

**5b. With your accounts.**
8. EAS project and credentials; development, staging and production builds.
9. Push and app links verified on real devices, iOS and Android.

**5c. Submission.**
10. Privacy forms, listings, review accounts, screenshots.
11. TestFlight internal, then external testers; Play internal track.

5a can start now. 5b and 5c wait on the table above.

## Out of scope

- Apple Pay and Google Pay (need a merchant ID).
- Password reset inside the app (stays on the web).
- An in-app notification list, an icon badge count, a language switch.
- GPS at check-in, analytics.
- Everything in Release 2: marketplace, offerings, portfolio, background
  check, earnings.

## How it will be checked

- BFF: unit tests plus real-database e2e for deletion (blocked cases,
  deactivation, erasure after the window), version config and token rotation
  (rotation, reuse revokes the session, grace window, sign-out).
- Mobile: unit tests for the update gate and the deletion screen; the three
  Maestro flows on iOS and Android.
- Web: existing Playwright suite, plus the settings deletion flow.
- All against the local Docker database. Staging and production are touched
  only by you.

## Approvals needed

1. S-D1: the 30-day window and what is kept.
2. S-D3: enforce reuse detection for mobile first, log-only for web.
3. S-D4: defer device attestation.
4. Go-ahead to start 5a.
