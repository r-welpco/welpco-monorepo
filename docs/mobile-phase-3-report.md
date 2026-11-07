# Mobile Phase 3: report (2026-11-07)

Phase 3 (welper core) is on `feat/mobile-phase-1`, commits `4ca231bc` to `04f2c95`. It is not pushed. The plan is [mobile-phase-3-plan.md](mobile-phase-3-plan.md).

## What a welper can do now

- **Welper tabs:** Today, Requests (with a live count badge), Jobs, Account.
- **Today:**
  - a job in progress and the next job, with check-in timing
  - new requests
  - the go-live checklist: steps the app has open natively, the others open the web in an in-app browser
  - your stats, plus links to Availability and Payouts
- **Requests:**
  - rich request cards
  - accept, with a confirmation that explains the card hold
  - decline, with an optional reason
  - clear notices for "payouts required" and for card problems
- **Jobs:** Upcoming, with in-progress jobs pinned, and Past, with earnings.
- **Job detail:**
  - customer trust card, when/where, open in Maps, answers, pay, receipt, history
  - check-in that unlocks when its window opens
  - cancel
- **Finish job:**
  - billed times on the 15-minute grid, with a live tax-included total
  - a comparison with the card hold, and notes
  - the "Complete job · $X" button captures payment
- **Availability:**
  - weekly hours drafted and saved explicitly, with "copy to" and validation
  - unsaved-changes guard
  - days off and holidays
- **Payouts:** Stripe Connect onboarding in an in-app browser; the status syncs when the browser closes.
- **Role switch:** welper to customer and back. The app creates the customer profile, and the customer screens load that profile's data.

## BFF changes

- **Stripe return URLs:** they contained two `?`, so the `connect`, `payment` and `session_id` parameters never parsed on web. Fixed with `appendQuery()`.
- **W1, ad-hoc-only welpers:** they couldn't be booked at all. They now can; days off and conflicting bookings still block a request. Unit and e2e tests cover it.

## Checked end to end in the iOS simulator

Run on the local stack: local Postgres, Stripe test mode, local MinIO.
1. Signed in as a seeded welper. Today showed the go-live checklist (2 of 5 steps done).
2. **Availability:** turned on Monday, copied it to Tuesday to Friday, saved. The DB had five 9:00–17:00 rows, and the checklist went to 3 of 5.
3. **Payouts:** "Set up payouts" created a Stripe test Connect account and opened `connect.stripe.com`. Closing the browser synced the status to "Action needed".
4. **Requests:**
   - A customer booking appeared with a badge.
   - Accept returned "Set up payouts to accept jobs", which is the correct path.
   - After marking payouts ready in the local DB, Accept worked: booking `accepted`, card hold `authorized`.
5. **Job:** Check in moved the booking to `in_progress`. Finish job prefilled 9:00–11:00, showed $54.62 and that it was over the $27.31 hold. Complete job captured payment: booking `payment_released`, receipt saved.
6. **Role switch:** to customer (customer profile created, customer tabs and checklist shown), then back to Welper (Today, with 1 completed job).

Bugs found during the simulator run and fixed:
- The availability day switch didn't toggle.
- The Requests badge showed "0".
- Finish job prefilled an invalid window after a late check-in.

## Regression checks

| Area | Result |
|---|---|
| BFF type-check, lint | pass |
| BFF unit tests | 858 passed |
| BFF e2e | the 34 failures are identical to the `main` baseline; all new e2e tests pass |
| Web | type-check and production build pass; your running web dashboard returns 200 on every call with no console errors |
| Packages | `domain` 96 tests, `validation` 37 tests; `api-client`, `types`, `ui`, `ui-native` type-check pass; eslint plugin tests pass; i18n sync check passes |
| Mobile | type-check and lint clean; 296 tests pass |

## Known gaps and follow-ups

- **Receipt evidence photos:** the BFF has no way to save them yet.
- **Payout approval:** accepting a booking only checks the stored payout choice, even if the Stripe account later becomes restricted (BFF quirk B11).
- **Some welper steps stay on the web:** offerings, service area, photo and background check open the web in an in-app browser. Making them native is Release 2.
- **Returning straight to the app after Stripe** needs universal links or a return-URL allowlist (Phase 4).
- **Timezone bug in day-off dates:** `createException` uses `new Date(dto.date)`, which shifts the date by one day on servers that aren't running in UTC.
- **Local test data:**
  - `quebec-welper-01` now has weekly hours, a Stripe test Connect account, `payout_method_choice=stripe`, and a customer profile.
  - There is one completed job between Maya and Marie.
