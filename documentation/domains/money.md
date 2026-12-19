# Money rules: booking, payment, payout, dispute, promo codes

Rules that move money or decide who is owed what. Amounts are cents in CAD unless a `$` is shown.
Pointers are `path:line` under `apps/bff/src/domains/`. A bare `:line` continues the file named just
before it in the same parentheses, else the section's main file. See also [operations.md](../operations.md).

## 1. Booking lifecycle

Statuses: `booking/entities/booking-request.entity.ts:5`. Allowed moves:
`booking/booking-state-machine.ts:8`. Here a bare `:line` is in `booking/booking.service.ts`.

| From | To | Triggered by |
|---|---|---|
| `pending` | `accepted` | Welper (`:1227`). Later visits of a series: the system (`:1915`) |
| `pending` | `declined` | Welper (`:1324`). A welper cannot cancel a pending request (`:1727`) |
| `pending` | `cancelled` | Customer (`:1705`), admin (`:1113`) |
| `accepted` | `in_progress` | Welper check-in (`:1345`) |
| `accepted` | `cancelled` | Customer, welper, admin, or the payment deadline job (`payment/payment.service.ts:723`) |
| `in_progress` | `completed` | Welper check-out or service receipt (`:1370`, `:1498`) |
| `in_progress` | `cancelled` | Admin only; `cancelByAdmin` does not use the state machine (`:1133`) |
| `completed` | `payment_released` | The system, when the receipt total is captured (`payment/payment-settlement.ts:83`) |
| `in_progress`, `completed`, `payment_released` | `disputed` | Either participant (`dispute/dispute.service.ts:477`) |
| `disputed` | `completed`, `in_progress` or `cancelled` | Admin resolution or withdrawal by the filer (section 5). `in_progress` when no service receipt exists yet |

`declined` and `cancelled` are terminal. `no_show` is in the enum, but no code sets it.

Creating and accepting:

- The customer needs a default saved card (`:741`, code `PAYMENT_METHOD_REQUIRED`) and a home address
  on the profile (`:743`). Nobody can book their own service (`:728`).
- The slot must be inside the welper's availability (`:792`) and must not overlap another `pending`,
  `accepted` or `in_progress` booking of that welper (`:2120`). Accept checks the overlap again.
- Acceptance checks Connect readiness (`booking/booking.service.ts`, `isPayoutAccountReady`).
  When the account ID is missing or Stripe is unreachable, the stored Stripe payout choice
  decides. An explicit negative response blocks acceptance. Payout eligibility is checked separately.
  The background check is optional (`safety-verification/background-check.service.ts:299`).
- Accept prepares the card authorization first, then changes the status (`:1268`). If the last step
  fails, the hold is released (`:1298`).

| Time rule | Value | Pointer |
|---|---|---|
| Booked duration | 60 to 720 minutes | `booking/dto/create-booking-request.dto.ts:98` |
| Check-in opens | 60 minutes before the scheduled start; late check-in is allowed | `:82`, `:441` |
| Receipt check-out | At most 60 minutes in the future and 120 minutes after the scheduled end | `:83`, `:470` |
| Billed time | 60 to 720 minutes | `:80`, `:470` |
| Free cancellation | Up to 24 hours before the scheduled start | `:79` |
| Reminder | 60 minutes before start, in-app and push; skipped if accepted inside that hour | `booking/booking-reminder.service.ts:14`, `:62` |
| Dispute and chat window | 24 hours after completion (setting `dispute_report_window_minutes`) | `booking/dispute-report-window.ts:4` |
| Receipt evidence | Photos only, at most 5 files of 10 MB each | `booking/receipt-evidence.ts:6` |

**Recurring series** (bare `:line` is in `booking/booking-series.service.ts`):

- Weekly or every two weeks, 2 to 52 visits (`booking/dto/booking-series.dto.ts:21`, `:32`), not from
  a job posting (`:88`). Only the first visit, a normal request, may carry a promo code.
- Series statuses: `pending`, `active`, `declined`, `ended`. It is `active` once the first booking is
  accepted (`:305`). Either side can stop it; accepted visits less than 24 hours away are kept when
  the customer stops (`:187`, `:217`). Two lost visits in a row end it (`:313`).
- An hourly job (`booking/booking-series.scheduler.ts:13`) creates visits up to 28 days ahead, never
  past `confirmedThrough` (`:324`). They are created already accepted; if the card authorization
  fails, the visit is cancelled (`booking/booking.service.ts:1905`).
- The customer confirms every 91 days (`:240`), with a reminder 14 days before the limit (`:402`).
  Without confirmation the series ends once no visit is open (`:396`).
- A new welper rate applies only to accepted visits more than 14 days away whose authorization is
  still `scheduled` (`:362`).

## 2. Pricing

| Element | Rule | Pointer |
|---|---|---|
| Welper rate | $1 to $1000 per hour | `profile-management/service-offering/dto/create-service-offering.dto.ts:49` |
| Customer rate | Welper rate x 1.25, rounded to the cent | `booking/booking-pricing.ts:14`, `:20` |
| Billed time | Check-in rounded down, check-out rounded up to 15 minutes, at least 1 hour | `booking/booking-pricing.ts:54` |
| Subtotal | `round(hours x round(customer rate x 100))` | `booking/booking.service.ts:461` |
| Promo discount | `round(subtotal x percentage / 100)`; discounted subtotal must be 50 cents or more | `promotions/promo-pricing.ts:11` |
| Tax | Stripe Tax on the discounted subtotal, added on top, service address first | `payment/booking-tax.service.ts:68`, `payment/booking-tax-address.util.ts:53` |
| Total charged | Discounted subtotal + tax | `booking/booking.service.ts:1562` |
| Welper share | `round(original subtotal x 0.8)`, before any promo discount | `booking/booking-pricing.ts:109`, `payment/welper-payout-ledger.service.ts:147` |
| Platform share | Discounted subtotal minus welper share: the platform pays for the promo | `payment/welper-payout-ledger.service.ts:148` |
| Stripe fee | Stored on the ledger row; not deducted from the welper | `payment/welper-payout-ledger.service.ts:155`, `:179` |

Default tax code `txcd_20030000`, or `STRIPE_BOOKING_TAX_CODE` (`payment/booking-tax.service.ts:14`).
The `booking_tax_rate_bps` setting is used only when Stripe is not configured (same file, `:158`).
The estimate at booking time uses the booked duration; the charge uses the receipt.

## 3. Payment

In this section a bare `:line` is in `payment/payment.service.ts`.

**Saved cards.** A SetupIntent with `usage: off_session`, cards only (`:355`). Removing the default
card promotes another one (`:422`). Customer endpoints: `payment/payment.controller.ts:36`.

**Authorization hold.** A manual-capture PaymentIntent, confirmed off-session, for one hour at the
customer rate plus tax, without the promo (`:524`, `payment/booking-tax.service.ts:128`).

| Environment variable (read at `:80`) | Default | Meaning |
|---|---|---|
| `PAYMENT_AUTHORIZATION_LEAD_HOURS` | 72 | The hold is placed this long before the start; an earlier accept stores status `scheduled` (`:186`) |
| `PAYMENT_AUTHORIZATION_DEADLINE_HOURS` | 24 | An accepted booking without a valid hold this long before the start is cancelled, no fee (`:723`) |
| `PAYMENT_AUTHORIZATION_CAPTURE_BUFFER_HOURS` | 6 | The card's capture deadline must reach the scheduled end plus this, or the hold is refused (`:163`) |
| `PAYMENT_AUTHORIZATION_MAX_AUTOMATIC_ATTEMPTS` | 2 | Automatic attempts after Stripe expires a hold (`:1171`) |

When the card needs 3-D Secure the status is `requires_action`; the customer completes it through
`POST /api/bookings/:id/payment-intent` until the deadline (`:825`).

**Capture.** The receipt sets the booking to `completed` and captures at once
(`booking/booking.service.ts:1600`, `:1616`):

- Capture `min(receipt total, hold)` from the hold (`:1525`). A total of 0 or less cancels the hold
  (`:1503`). The rest is charged with a second off-session PaymentIntent, kind `delta_receipt`
  (`:1551`); if the card asks for authentication, the customer gets a client secret (`:1654`).
- With a promo, a remainder of 1 to 49 cents is raised to 50 by capturing less from the hold (`:1531`).
- If the hold expired or was cancelled (for example while a problem report was open), nothing is
  captured from it and the whole receipt total is charged as the second, off-session payment.
- If capture fails, the receipt is kept, the customer is notified and a job retries
  (`booking/booking.service.ts:1636`, `payment/payment.service.ts:1779`).
- When gross captured amounts exactly match the receipt total and no payment row is open or failed, the booking
  becomes `payment_released`, `paymentReleasedAt` is set once, the ledger row is written and the
  promo is redeemed (`payment/payment-settlement.ts:59`, `:75`, `:89`, `:93`, `:109`).
  This is settlement of the booking. A transfer to the welper and a bank payout are separate steps.
  A mismatch prevents settlement. Review excess captures before taking action. Refunds do not
  create an unpaid balance.

**Cancellation** (`booking/booking.service.ts:1742`, `payment/payment.service.ts:1343`):

| Case | Result |
|---|---|
| Any cancel of a `pending` booking | Nothing is held yet. No charge |
| Customer cancels `accepted`, 24 hours or more before start | Hold cancelled. No charge |
| Customer cancels `accepted`, less than 24 hours before start | Fee = one hour at the customer rate plus tax, capped at the hold, captured with reason `late_cancellation` (`payment/payment.service.ts:1379`) |
| Customer cancels after the scheduled start | No fee, on purpose (`booking/booking.service.ts:1755`). The welper can check in from 60 minutes before the start and a checked-in booking cannot be cancelled, so a booking still cancellable after its start is one the welper has not arrived for |
| Welper, admin or the payment deadline job cancels | Hold cancelled. No fee (`payment/payment.service.ts:1355`) |
| Fee capture fails, or the hold is not authorized | Hold cancelled. No fee, no payout line, and both sides get the normal cancellation notice (`payment/payment.service.ts:1409`, `booking/booking.service.ts:1794`) |
| Cancel after capture | No automatic refund, only a log line (`booking/booking.service.ts:1782`) |
| Notices | The other side is told by email, in-app and SMS. The person who cancelled gets a confirmation by email and in-app, no SMS; for a customer charged the late fee it says one hour is retained (`booking/booking.service.ts:1815`) |
| Late fee and the welper | A captured fee gets a payout line (`payment/payment.service.ts:1432`, `payment/welper-payout-ledger.service.ts:227`), split like one normal hour: the welper gets one hour at their own rate, the platform keeps the service fee and holds the tax. The line is dated at the capture and follows the usual hold and Monday batch. No other cancelled booking has a line |

If Stripe cancellation times out, the backend retrieves the PaymentIntent. An unconfirmed release
leaves the payment open for reconciliation. The booking cancellation itself still stands.

**Statuses.** Payment rows (`payment/entities/booking-payment.entity.ts:5`): `pending`,
`requires_action`, `authorized`, `captured`, `canceled`, `failed` (from Stripe: `:1038`). The
booking's `paymentAuthorizationStatus`: `scheduled`, `authorized`, `requires_action`, `failed`,
`canceled`. The phase sent to clients adds `none`, `pending` and `captured` (`:2027`).

**Webhooks** (`POST /api/webhooks/stripe`, `payment/stripe-webhook.controller.ts:35`):

| Event | Effect |
|---|---|
| `setup_intent.succeeded` | Saves the card and sets the default (`:1982`) |
| `payment_method.detached` | Promotes another default card (`:1953`) |
| `payment_intent.succeeded`, `.amount_capturable_updated`, `.canceled` | Mirrors the status and tries settlement; an automatic Stripe expiry schedules a new attempt (`:1987`, `:1107`) |
| `payment_intent.payment_failed` | Row becomes `failed`; customer notified (`:1994`) |
| `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed` | Syncs refunds, the ledger share and any dispute refund workflow (`:2010`, `:2016`) |
| `transfer.created`, `transfer.reversed` | Syncs the payout transfer and recovery tasks (`payment/stripe-webhook.controller.ts:84`, `:88`) |
| `checkout.session.completed`, `metadata.purpose = background_check` | Marks the background check as paid (`payment/stripe-webhook.controller.ts:73`) |
| `payout.failed` | Log line only (`payment/stripe-webhook.controller.ts:92`) |

**Idempotency.** `PaymentService.processWebhookEvent` claims the event ID in
`processed_webhook_events`. Concurrent deliveries wait up to five seconds. A handler failure
rolls back the claim, but writes through other database connections can survive. The controller
handles background checks before the claim and transfer callbacks after it. Reconcile the actual
payment and ledger before retrying an uncertain operation. A claim alone cannot establish that all
effects completed or that callbacks arrived in order.

Delayed authorization and failure events cannot replace a completed capture. Both charge and
refund events update the cumulative refund and the payout line in one transaction. Only a committed
increase triggers a refund notification. The total only goes down when Stripe reports a refund as
failed or cancelled: the backend then takes Stripe's own `amount_refunded`, restores the welper's
share and logs an error (`payment/payment-settlement.ts`, `reverseRefundTotal`). The customer is
not notified again.

Stripe calls carry fixed keys: `booking-<id>-authorize-v2-<attempt>` (`:40`),
`receipt-<receiptId>-capture-<pi>` (`:1588`), `receipt-<receiptId>-confirm-<pi>` (`:1628`),
`payout-welper-<welperId>-<hash of line ids>` (`payment/payout-idempotency.util.ts:4`).

## 4. Payouts

**Onboarding.** Stripe Connect Express account, country CA, capabilities `card_payments` and
`transfers` (`payment/stripe-connect.service.ts:157`). Complete when details are submitted and
charges or payouts are enabled (same file, `:193`). Welper endpoints: `payment/payout.controller.ts:34`.

**Ledger** (`payment/welper-payout-ledger.service.ts:128`). One row per booking, written at
`payment_released`. Net = welper share minus the welper's part of any refund. Statuses
(`payment/entities/payout-ledger-status.enum.ts:1`):

| Status | Meaning | Welper sees (`payment/welper-earnings.ts:33`) |
|---|---|---|
| `pending` | Waiting for a batch | pending |
| `scheduled` | Attached to a batch in review | scheduled |
| `transferred` | Stripe transfer created | paid |
| `failed` | Transfer failed; picked up by the next batch build | delayed |
| `excluded` | Not payable now: `stripe_fee_pending`, `stripe_tax_pending`, `dispute_open` or `fully_refunded` | on_hold |

**Eligibility** (`payment/payout-batch.service.ts:191`): status `pending` or `failed`, no transfer
id, net above 0, Stripe fee known, booking payable (`payment_released` or `completed`, or `cancelled`
with a captured late fee; `isBookingPayable`, `payment/payout-eligibility.ts:120`) and not disputed,
released on or before the payout date, and 24 hours elapsed since `paymentReleasedAt`
(`PAYOUT_HOLD_HOURS`, `payment/payout-eligibility.ts:6`, `:55`).

**Batches are manual** (bare `:line` is in `payment/payout-batch.service.ts`). No job builds or pays
a batch. An admin builds a batch for a Monday (America/Toronto, `payment/payout-eligibility.ts:4`,
`:73`), reviews it, then approves it, which executes it in the same call (`:266`, `:568`). Approval
needs status `review` and the payout date reached (`:575`, `:578`). A welper whose Stripe account
cannot receive payouts is left out: their lines go back to `pending` for the next batch and the
batch records them under `leftOut`; approval is refused only when nobody can be paid (`:589`,
`:616`). One Stripe transfer per welper, `transfer_group` = batch id (`:1072`). Batch statuses
(`payment/entities/payout-ledger-status.enum.ts:9`): `review`, `executing`, then `completed`,
`partial` or `failed` (`:990`). `approved` is defined but never set. Moving money from the Connect
balance to the welper's bank follows Stripe's payout schedule, outside the app.

**Interrupted run.** The run records its outcomes on the batch after every welper (`:939`). A batch
still `executing` with no recorded progress for 10 minutes (`PAYOUT_BATCH_RESUME_AFTER_MINUTES`) can
be resumed by an admin (`:692`); nothing resumes it automatically. A resume pays only lines that are
still `scheduled` with no transfer. It first lists the Stripe transfers of the batch (`:775`): one
that exists for a welper is recorded on the lines and never sent again, and is flagged in the
summary when its amount differs or it was reversed. The final status counts every line of the batch
(`:956`).

## 5. Disputes

In this section a bare `:line` is in `dispute/dispute.service.ts`.

- **Who and when.** Either participant (`:473`), while the booking is `in_progress`, or within the
  report window after completion for `completed` and `payment_released` (`:479`,
  `booking/dispute-report-window.ts:20`, `:46`). One open dispute per booking (`:486`).
- **Effect.** The booking becomes `disputed` (`:509`) and cannot be cancelled. Its ledger row becomes
  `excluded` with reason `dispute_open` and leaves any batch in review; a transferred row is not
  touched (`payment/welper-payout-ledger.service.ts:282`).
- **Statuses** (`dispute/entities/dispute-status.enum.ts:9`): `open`, `awaiting_refund`,
  `awaiting_recovery`, `resolved` and `withdrawn` are used. `in_review`, `escalated` and `closed`
  exist but nothing sets them.
- **Answer.** The participant who did not file can answer once, while the dispute is `open`
  (`:688`, `POST disputes/:id/response`): a message of 10 to 5,000 characters and up to 5 evidence
  references, checked like the report's. It is stored on the dispute row, cannot be edited, and does
  not change the dispute or booking status. The filer is notified; both participants and admins see
  it. An admin can resolve without waiting for it.
- **Files.** Both participants and admins can open the files on the report and on the answer.
  Each read returns links that last 15 minutes, so the web report page and the mobile report
  screen reload the dispute every 10 minutes while open. Files show as "Attachment 1", not under
  their original name, which is not stored.
- **Withdrawal.** The filer only, while `open` (`:1097`). The booking returns to `completed`, or to
  `in_progress` when it has no service receipt, so the welper can still submit it (`:1144`).
- **Resolution** (admin, `:810`). Types: `refund`, `partial_refund`, `warning`, `no_action`, `closed`
  (`dispute/dto/create-resolution.dto.ts:5`). Booking outcome: `completed` (default) or `cancelled`.
  "Completed" on a booking without a receipt puts it back to `in_progress`; "cancelled" releases a
  card hold that was never captured. A decision without a refund cannot cancel a booking that has a
  captured payment: it is refused, because the customer would stay charged and the welper unpaid.
- **Refunds are issued by hand in the Stripe Dashboard.** The app never creates a refund. A refund
  resolution stores a target amount and sets the dispute to `awaiting_refund` (`:869`, `:908`).
  Refund webhooks confirm it (`payment/stripe-operations.service.ts:403`): at the target, the dispute
  is `resolved` and the booking outcome applied (`payment/stripe-operations.service.ts:660`); above
  the target, the workflow becomes an `exception`. An admin can then record the refunded amount as
  the decision (`POST disputes/:id/resolution/refund/accept-confirmed`, audited as
  `dispute.refund_decision.amended`). The admin sends the displayed `expectedConfirmedCents`.
  A changed amount requires a refresh and a new confirmation. Any existing recovery task retains
  its recovered funds and uses the revised target. A decision
  cannot be changed in any other way.
- **Refund and the welper.** Before transfer, the welper's net drops in proportion to the refund
  (`booking/booking-pricing.ts:124`, `payment/welper-payout-ledger.service.ts:320`); at net 0 the row
  is `excluded` as `fully_refunded`. After transfer, a recovery task is opened and the dispute waits
  in `awaiting_recovery` until transfer reversals made in Stripe cover it
  (`payment/stripe-operations.service.ts:439`, `:483`).
- After a non-refund resolution or a withdrawal, a `dispute_open` row returns to `pending`
  (`payment/welper-payout-ledger.service.ts:305`). `paymentReleasedAt` is not reset.

## 6. Promo codes

User-facing behaviour: [customer-promo-codes.md](../../docs/customer-promo-codes.md). Bare file names
are in `promotions/`.

- Percentage only, a whole number from 1 to 99 (`promo.dto.ts:38`). Code format `^[A-Z0-9_-]{3,32}$`,
  upper case (`promo.dto.ts:36`). Usage is `once_per_customer` or `reusable` (`promo.dto.ts:39`).
- A new code is inactive until an admin activates it (`promotions.service.ts:149`). Every edit makes
  a new revision (`promotions.service.ts:170`). The client sends the code with the revision it saw; a
  mismatch fails with `PROMO_CHANGED` (`booking/booking.service.ts:734`).
- Error codes: `PROMO_INVALID`, `PROMO_INACTIVE`, `PROMO_EXPIRED`, `PROMO_CHANGED`,
  `PROMO_ALREADY_USED`, `PROMO_RESERVED`, `PROMO_MINIMUM_AMOUNT` (`promotions.service.ts:22`).
  `POST /api/promotions/validate` changes nothing; 20 calls a minute (`promotions.controller.ts:27`).
- Redemption states (`promo.entities.ts:24`), one row per booking: `reserved` at booking creation
  (`booking/booking.service.ts:832`), `redeemed` at settlement (`payment/payment-settlement.ts:109`),
  `released` when the booking is declined or cancelled (`booking/booking.service.ts:1330`, `:1767`).
- The discount applies to the receipt subtotal, not to the hold, and never reduces the welper share.
