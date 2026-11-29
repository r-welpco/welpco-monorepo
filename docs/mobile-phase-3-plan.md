# Mobile Phase 3: Welper core

Status: Approved 2026-11-07. The user asked to plan, execute and verify in one go, using the recommended decisions. Implementation is on `feat/mobile-phase-1`.

Builds on Phase 2 ([mobile-phase-2-plan.md](mobile-phase-2-plan.md)). Parent plan: [mobile-app-plan.md](mobile-app-plan.md) (Phase 3: requests, accept/decline, check-in/out, receipt, availability, Connect payout setup, BFF-8).

## Goal

A welper can run their work from the phone:
- see and answer booking requests
- know what's on today
- check in
- finish the job by submitting the receipt
- manage their weekly hours and days off
- connect their payout account

A welper can also switch to customer mode and back.

## What the code says

**Accepting needs a payout account, nothing else**
- Accepting is blocked only by `PAYOUT_ACCOUNT_REQUIRED` (`booking.service.ts:1097-1110`). That passes when the welper chose Stripe payouts or Connect onboarding is complete.
- The background-check gate (`assertCanAcceptBookings`) is a no-op.
- Accepting may place the card hold right away, so it can also fail with `PAYMENT_METHOD_REQUIRED`, `payment_requires_action` (customer side) or a Stripe message. The booking then stays pending.

**Check-in and finishing a job**
- **Check-in** opens 60 minutes before the start. `booking.checkInAvailableAt` says when (the error's `availableAt` is stripped by the error filter).
- **Finishing a job is submitting the service receipt.** `POST /bookings/:id/service-receipt {billingCheckInAt, billingCheckOutAt, notes ≤2000}` completes the booking and captures payment.
  - The draft endpoint previews the times (15-minute grid, minimum 1 h, maximum 12 h) and the total.
  - Billing window rules:
    - check-in no earlier than 60 minutes before the scheduled start
    - check-out no later than 2 h after the scheduled end, and no more than 1 h into the future
- **No receipt evidence.** The API can read receipt evidence files but has no way to write them. The parent plan's "receipt + evidence" becomes "receipt" for now.

**What a welper sees and can do on bookings**
- The welper's booking list and detail include `customerFirstName`, `customerPhotoUrl`, the full customer address (in every status), and `welperEarningsCents` once completed.
- `GET /profiles/customer/:id/summary` gives a customer trust card: rating, completed bookings, member since.
- `availableActions`:

  | Status | Actions |
  |---|---|
  | pending | accept, decline |
  | accepted | cancel, plus check-in once its window opens |
  | in_progress | check-out (submit the receipt) |

- Mutation responses are bare, so the app refetches detail after each one.

**Availability**
- `GET/PUT /profiles/me/availability` is a weekly schedule.
  - Slots look like `{dayOfWeek 0=Sun..6, startTime, endTime}`.
  - PUT replaces the whole schedule and isn't validated server-side.
- Days off are `/exceptions` attached to the first calendar row. They need at least one slot to exist.
- Web saves the whole schedule on every keystroke and has no overlap check.

**Payouts**
- Connect onboarding: `POST /payment/connect/account-link {locale}` returns `{url}`.
- The return URLs are fixed web pages (the double-`?` bug is fixed, commit `4ca231bc`).
- `POST /payment/connect/sync` and `GET /status` report onboarding status.

**Setup checklist**
- `GET /profiles/me/setup-checklist` returns these tasks:
  - required: email, service area, offering, availability, photo
  - optional: background check and payout; for minors, guardian approval replaces the background check and is required
- Task `href`s are web routes.
- Search visibility needs every required task done.

**Role switch**
- `X-Welpco-Role: customer` lets a welper account act as a customer.
- `POST /profiles/me/customer-profile` (sent with that header) creates the customer profile, idempotently.
- Nothing tells the app in advance whether a welper account already has a customer profile.

**Bug: ad-hoc-only welpers can't be booked**
- Welpers who chose "ad-hoc only" have no calendar rows.
- `isSlotAvailable` fails for them, so every booking request returns 400.

## Scope

**In:**
- Welper shell.
- **Today** home:
  - in-progress job
  - today's and upcoming jobs
  - pending-request count
  - go-live checklist
- **Requests:** pending requests with accept and decline, including the payout-required path.
- **Jobs:** upcoming and past.
- **Job detail:**
  - customer card
  - when, where, answers, notes
  - earnings and price
  - check-in
  - finish the job (receipt with time pickers and a live preview)
  - cancel
- **Availability:** weekly hours editor with an explicit Save, overlap and length validation, and days-off management (including holidays).
- **Payout setup:** Connect onboarding in an in-app browser, then a status sync when the browser closes.
- **Role switch:** welper to customer and back.
- **BFF fix W1:** ad-hoc-only welpers can be booked; conflicts with their other bookings still apply.

**Out (with where each goes):**
- **Opened as web pages from the app** (in-app browser to the web dashboard tab): editing offerings, service area, bio and photo, plus portfolio and the background-check purchase. These are Release 2 in the parent plan; the checklist links to them.
- Chat and push (Phase 4).
- Receipt evidence photos (needs a BFF write path).
- Earnings view (Release 2).
- Guardian flows (web).

## Decisions

**W-D1. Navigation: role-specific native tab bars.**
- Welper mode has four tabs:
  - **Today:** what needs you now
  - **Requests:** pending requests, with a badge count
  - **Jobs:** Upcoming and Past
  - **Account**
- Customer mode keeps Explore, Bookings and Account.
- The (app) layout picks the set from the acting role.
- Task screens push above the tabs: job detail, finish job, availability, payout.

**W-D2. Acting role is stored on the device.**
- A welper account's chosen mode (`welper` or `customer`) is saved in SecureStore. It's sent as `X-Welpco-Role` through `getAuthContext().actingRole`, the same as on web.
- Switching to customer mode:
  1. Creates the customer profile.
  2. Clears the query cache.
  3. Navigates to the customer home.
- Switching back clears the mode.
- Customer accounts never see the switch.

**W-D3. Finishing a job is one sheet, in three parts.**
1. Billed start and end times, prefilled from the draft's suggestion and snapped to 15 minutes.
2. A live total from the draft endpoint, debounced. It shows the original hold and notes that an extra charge may apply.
3. Optional notes.

On submit the job completes. If the customer's bank must approve an extra charge, the welper sees a calm note saying the customer has been asked.

**W-D4. Availability edits are drafts with an explicit Save.**
- Unlike web, nothing saves until you tap Save.
- Weekly hours show as a day-by-day list. Each day has slots; you can add a slot, copy hours to other days, or remove a slot.
- Validation before saving:
  - end after start
  - at least 1 hour
  - no overlapping slots on the same day
- Days off are a separate section: add a single date or a range with a reason, add from the province's holiday list, or remove one.

**W-D5. Payout setup goes through an in-app browser** (`expo-web-browser`).
1. The app requests an account link and opens it.
2. When the browser closes, the app calls `/payment/connect/sync` and refreshes the checklist.
3. The screen shows a clear connected / not connected / action-needed state, from `chargesEnabled`, `payoutsEnabled` and `detailsSubmitted`.
- No deep link is needed. Returning straight to the app (a universal link, or a BFF return-URL allowlist) is Phase 4.

**W-D6. Setup tasks the app doesn't build open the web dashboard tab in an in-app browser.**
- These are offerings, service area, photo and background check.
- The app refreshes the checklist when the browser closes.
- Tasks the app does build open natively: email verification, availability, payout.

**W-D7. Shared welper logic moves to `@welpco/domain`**, as in Phase 2, with web re-exports:
- welper setup-checklist normalizing and grouping
- welper booking stats and counts
- receipt preview helpers

## BFF changes

| # | Change | Why |
|---|---|---|
| W1 | Ad-hoc-only welpers (`availabilityAdHocOnly` and no available calendar rows) skip the weekly-slot check at booking create. Blackout exceptions and conflicts with their other bookings still apply. | Today every request to them fails (bug B2). Covered by unit and e2e tests. |

No other BFF change. Payout and receipt flows use the existing endpoints.

## Verification

- **Unit tests:** domain helpers; mobile reducers and validators (availability, finish-job form, role store); W1 in the BFF unit and e2e suites.
- **Simulator, as a seeded welper on the local stack:**
  1. Requests: accept the QA customer's pending booking. Payout readiness is set up in the local DB, and the card hold is scheduled.
  2. Check-in: use a booking whose window is open.
  3. Finish the job: preview, submit, then confirm the booking is completed with a receipt.
  4. Availability: edit hours, save, reload; add a day off.
  5. Payout screen: link creation opens the Stripe test onboarding.
  6. Role switch to customer and back.
- **Regression:** the same full suite as Phase 2: BFF unit and e2e (e2e compared against the main baseline), web type-check, lint and build, all packages, and mobile.
