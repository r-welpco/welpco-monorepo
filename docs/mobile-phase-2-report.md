# Mobile Phase 2: overnight report (2026-11-07)

Phase 2 (customer core) is implemented on `feat/mobile-phase-1`, commits `3cf89f95` to `92e324a0`. It is not pushed: this machine's GitHub login can't push to `r-welpco/welpco-monorepo`.

## What the app does now (customer)

The app no longer copies the web dashboard. It uses a native shell:
- **Explore** is a search-first home. It shows:
  - a greeting
  - a search pill
  - your location (GPS or postal code)
  - your next booking
  - setup progress, until address and card are done
  - category tiles
- **Bookings** has Upcoming and Past tabs, with anything that needs your action pinned on top.
- **Account** holds personal info, home address, payment methods, language, help, legal and sign-out.
- Tasks open as pushed screens or modals over the tabs: welper profile, the 3-step booking flow, booking detail, review, and report a problem.

Flows checked end to end on the iOS simulator against the local stack (local Postgres, test-mode Stripe, Mailpit, local MinIO):
1. **Search and profile:** sign in, then set location by GPS, then search. The results show "10 Welpers found" (correct plural form). Opening a welper profile shows offerings, hours and stats, with a sticky Book bar.
2. **Address and card:** add a home address (it's validated and saved). Add a card through Stripe's payment sheet in test mode with card `4242`; it becomes the default.
3. **Booking:**
   - Step 1 is the service type plus that service's own questions.
   - Step 2 is a date picker, with the welper's hours shown as tappable chips that fill in the times.
   - Step 3 is the price, notes, an address and card check, and the cancellation policy.
   - Then the request is sent and a "Request sent" screen explains what happens next.
4. **Bookings and detail:** the row shows the welper's name and photo. The detail screen shows the status, when, where, your answers, price and history, and lets you cancel.
5. **Completed booking:**
   - Leave a 5-star review; it's saved and shown on the booking.
   - Report a problem with a photo. The photo is re-encoded to 2048 px with no GPS data, uploaded to MinIO, and the dispute is created. The booking becomes disputed and shows "Open" on the detail.
6. **Other states:** the "profile not available" screen, and dark mode.

## Bugs found while testing in the simulator (all fixed)

- Plural strings showed raw keys, because Hermes has no `Intl.PluralRules`. I added a polyfill.
- The booking was created but the app stayed on step 3, because a partial navigation reset isn't allowed in expo-router 58.
- The photo picker never opened when chosen from an Alert over a modal. It now uses the native iOS action sheet and opens the picker after the sheet closes.
- Duplicate date/time answers showed on booking detail, and the service type was repeated in the review summary.
- Names were followed by a double period ("Jordan T..").

## Checks (all run tonight)

| Area | Result |
|---|---|
| BFF type-check, lint | pass |
| BFF unit tests | 846 passed |
| BFF e2e | all new specs pass; the 34 older failures are the same set as on `main` (fixed by the stale-e2e follow-up card) |
| Web | type-check and production `next build` pass; your live dev web and BFF still return 200 everywhere with no console errors |
| Packages | `domain` (61 tests), `validation` (37), `api-client`, `types`, `ui`, `ui-native` type-check, and the eslint plugin's tests all pass |
| Mobile | type-check and lint clean; 177 tests pass, including EN/FR message parity |

## Decisions I took (from the plan, plus one more)

- **D1–D11 as recommended.** No map; Stripe payment sheet; shared `@welpco/domain` package that web re-exports; photos re-encoded; BFF change B1 (welper name, photo and offering on customer bookings).
- **D2 revised: Expo Go stays the dev runtime.** Every Phase 2 native module works in Expo Go, so there's no `expo-dev-client` yet.
- **Native tab bar** (`expo-router/native-tabs`) with three destinations, instead of the web's dashboard tabs.

## Local setup changes

These are on your machine only; none of them are committed.
- `apps/mobile/.env.local`: the Stripe **test** publishable key, copied from `apps/web/.env`.
- The worktree's `apps/bff/.env.local`: local DB, Stripe test secret, and a test MinIO (`welpco-minio-qa`, now stopped; `docker rm welpco-minio-qa` removes it).
- In the main checkout I ran `pnpm install` (new workspace packages) and fast-forwarded `feat/mobile-phase-1`. Your `nest --watch` BFF rebuilt and is healthy on local Postgres.
- Local test data:
  - customer `mobile-qa@welpco.test`, with test-only password `MobileQa123!`
  - two bookings with Jordan T.
  - one review and one dispute

## Still to do or decide

1. **Push and open the PR.** From your terminal: `git push -u origin feat/mobile-phase-1`.
2. **Your MinIO on :9000.** The compose `welpco-minio` couldn't start because something else already holds port 9000. Dispute photos and profile uploads on your stack need it.
3. **Sign-up, forgot password and resend in the app.** These still need either the real Turnstile widget or Cloudflare's test keys in your local env files.
4. **Not covered by the simulator run:**
   - bank authentication (approving a hold or extra charge), which needs an accepted booking and test card `4000 0027 6000 3184`
   - French on a device
   - Android
5. **Follow-ups listed in `docs/mobile-phase-2-plan.md`** ("Found along the way"), notably: ad-hoc welpers can't be booked, and withdrawing an in-progress dispute skips the payment capture.
