# Customer promo codes

Deploy the `CustomerPromoCodes20261013120000` migration and BFF before deploying the web/admin changes. New columns retain existing behavior for historical bookings. Create the first campaign inactive and verify it in Stripe test mode before activation.

All BFF replicas must support promos before activation. After bookings use a promo, keep the promo-aware backend and schema: disable codes and ship a forward fix rather than rolling payment code back to a version that ignores booked discounts.

Admins manage codes at `/promo-codes`: immutable identifier, whole-number percentage (1–99), once per customer/reusable, active flag, optional Toronto expiry. Codes are disabled rather than deleted. Admin edits affect new bookings; booking snapshots remain valid after edits or expiry. Large discounts can create negative platform earnings because Welper gross is preserved.

Customers apply one code on the booking-request screen, underneath the original hold card. The hold and cancellation fees are unchanged. The backend discounts the actual service subtotal, including the platform share, then obtains the final tax quote. The minimum discounted one-hour subtotal is CAD 0.50. If a promo leaves an additional balance below CAD 0.50 above the hold, partial capture is reduced so the additional PaymentIntent is CAD 0.50; the sum charged stays exactly equal to the receipt total.

Validation is read-only. Booking creation locks the code, rechecks eligibility and revision, and reserves the redemption atomically. Full service payment redeems it. Decline/customer cancellation/Welper cancellation/admin cancellation/authorization-deadline cancellation release reserved uses. Refunds never restore a redeemed use. A single-use claim checks all reserved/redeemed history, including uses created while a code was reusable.

Money fields: `originalSubtotalCents` is the original service amount; `discountCents` is the Welpco-funded reduction; `subtotalCents` is the discounted taxable amount; `taxCents` and `totalCents` are the authoritative Stripe Tax/receipt amounts. Welper gross derives from the original subtotal. Platform gross is the discounted subtotal minus Welper gross. Promo refund allocations use original Welper gross and the cumulative refunded share of the actual customer payment.

Interfaces:

- `POST /api/promotions/validate`: authenticated customer, code/offering ID/optional duration, returns snapshot and optional pre-tax estimate; 20 attempts per minute per customer.
- `GET/POST /api/admin/promo-codes`, `PATCH /api/admin/promo-codes/:id`: admin only; updates generate a new revision and are audited.
- Booking creation accepts optional `promoCode` and `promoRevision` together. Pricing and usage never come from client-supplied percentages or amounts.
- The existing receipt draft GET accepts optional paired billing times for an authoritative discounted preview without capture.

Verification: run the focused promotion, booking, payment, tax, payout-ledger, Stripe-operations, and payout-batch Jest suites. The real transaction suite `promotions.postgres.spec.ts` is opt-in with `PROMO_TEST_DATABASE_URL` pointing at a **dedicated disposable PostgreSQL database**, never an application database. It creates and removes an isolated test schema. It checks the migration, simultaneous single-use/reusable claims, rollback, revisions, and lifecycle idempotency.

Stripe test-mode acceptance: complete a direct booking and a marketplace-linked booking with a code; verify unchanged holds, final discount/tax/receipt, original Welper earnings, and correct platform earnings. Repeat once/reusable codes, decline/cancel/resubmit, additional authentication, partial/full refunds before and after payout, and the small-delta case. Check the English/French card on desktop/mobile and printed receipts. No campaign should be activated until those end-to-end checks pass in the deployed test environment.

Recovery safeguards: confirmed receipt amounts and IDs are never deleted after a payment error. Retries serialize on the booking, read Stripe's current state, reuse receipt payment intents and stable idempotency keys, and leave customer-authentication/processing states alone. The existing 15-minute payment scheduler resumes pending confirmed receipts. Dispute cancellation releases reserved promos; resolution or withdrawal to completed rechecks payment and ledger creation. Refunds recorded before a ledger exists are incorporated when it is created. Previously released bookings keep their original payout eligibility timestamp.

`receipt-recovery.postgres.spec.ts` uses the same disposable `PROMO_TEST_DATABASE_URL` convention and its own isolated schema. It exercises real booking locks, concurrent receipt retries, a lost capture response with transaction rollback, and refunds recorded while disputed before the first ledger. Stripe is mocked; these tests do not replace deployed Stripe test-mode acceptance.
