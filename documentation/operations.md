# Operations

Deployment, release order, Stripe setup, scheduled jobs and the payment and payout runbook. Business
rules are in [domains/money.md](domains/money.md); local setup is in [development.md](development.md).
Pointers are `path:line`. Admin endpoints are under `/api/admin`, in
`apps/bff/src/domains/user-management/admin/admin.controller.ts` (cited below as `admin.controller.ts`).

## 1. What is deployed

| Part | Build | Run |
|---|---|---|
| Backend `apps/bff` | `pnpm --filter @welpco/bff build` gives one bundle, `dist/main.js` | `node dist/main`: an HTTP server on `PORT`, default 3000 (`apps/bff/src/main.ts:167`) |
| Web `apps/web`, admin `apps/admin` | `next build` | Next.js hosting |
| Mobile `apps/mobile` | EAS profiles `development`, `staging`, `production` (`apps/mobile/eas.json`) | App stores, internal distribution |
| Database | Postgres. The hosted Neon database is staging and production | |

- **The repository holds no deployment configuration.** There is no `vercel.json`, no Dockerfile, no
  `.github` workflow and no serverless entry point for the backend. Projects, domains and environment
  variables are set in the hosting dashboards. Code comments name Vercel as the host
  (`apps/bff/webpack.config.js:17`, `apps/bff/.env.example:122`).
- **CI.** `.github/workflows/ci.yml` runs `pnpm check` on pushes and pull requests to `main` and
  `preview`. It does not deploy and runs no end-to-end tests: run `pnpm test:e2e:local` and
  `pnpm test:web:local` before a release. The Husky hooks still gate locally: `pre-commit` lints
  staged files, `pre-push` runs type-check, lint, tests, design lint and the message sync.

## 2. Runtime

- **Node.** Node 26 and pnpm 12 are pinned through Volta and `package.json`. The backend needs Node
  22.12 or newer in any case: the bundle loads ESM-only packages with `require()`.
- **Time zone.** The process forces UTC (`apps/bff/src/main.ts:15`); payout dates use America/Toronto.
- **Database TLS** is on when `NODE_ENV=production`, `DB_SSL=true` or `PGSSLMODE=require`
  (`apps/bff/src/database/db-cli-options.ts:39`).
- **Routes.** Everything is under `/api` (`apps/bff/src/main.ts:97`). Health check: `GET /api/health`,
  which also pings the database (`apps/bff/src/health/health.controller.ts:19`). Swagger is served
  only when `NODE_ENV` is not `production` (`apps/bff/src/main.ts:151`).
- **Email.** Set `RESEND_API_KEY` in hosted environments; SMTP is the local fallback
  (`apps/bff/.env.example:26`).
- `RestoreProfileVisibility` clears the owner opt-out that `ProfilePrivacy` set on profiles last changed
  before 2026-12-19 03:58 UTC. Those welpers become public again at their next setup check if their
  setup is complete. Later changes are kept as owner choices. `TimeOffSlotLink` drops the old foreign key from time off to weekly hours.
  Apply `RetiredHandles` before deploying the handle and account deletion changes.
- Set `CRON_SECRET` on the backend project. Vercel calls `POST /api/internal/expire-direct-requests`
  every 5 minutes with it, on production deployments only. Without it the endpoint answers 404, new
  direct requests get no 24-hour deadline, and the backend logs a warning at startup. On preview
  deployments an overdue request reads as cancelled, but its card hold and promo code are only
  released when the endpoint is called by hand. The endpoint attempts both expiration steps
  and returns HTTP 503 if either fails. Check the API logs for the failed step before retrying.
- Apply the `CreateAuthExpirations` migration before deploying the API. Reset links and session
  revocations held only in memory on older instances do not carry over during the upgrade.
- Scheduled jobs still require an always-running process. Geocode caching is per instance.

## 3. Release order

1. Run `pnpm check` locally. It never touches a real database.
2. **Run pending migrations against the target database.** This is a deliberate release step and
   the owner does it. It is the only command that is ever pointed at the hosted database: no tests,
   no seeds, no fixtures, no experiments run there. Everything else uses the local docker Postgres.
   The runner is `pnpm db:migrate`; it reads the `DB_*` variables, and variables set in the shell win
   over `apps/bff/.env.local` (`apps/bff/src/database/run-migrations.ts:44`).
3. Deploy the backend. New code expects the new schema, so it goes after the migrations.
4. Deploy web and admin. They expect the new API, so they go after the backend.
5. Mobile: build with EAS only when the release needs a new binary.

Between steps 2 and 3 the old backend runs on the new schema. Write migrations so that this works:
add first, remove in a later release.

## 4. Stripe

- **Platform webhook** — Choose **Your account** and send the events below to
  `POST https://<backend host>/api/webhooks/stripe` using `STRIPE_WEBHOOK_SECRET`.
- **Connect webhook** — Choose **Connected accounts** and send only `payout.failed` to
  `POST https://<backend host>/api/webhooks/stripe-connect`. Store that destination's signing
  secret in `STRIPE_CONNECT_WEBHOOK_SECRET`. The platform subscription alone cannot report
  a Welper's bank payout failure.
- **API version.** The endpoint in the Stripe dashboard must use the version pinned in
  `apps/bff/src/domains/payment/stripe-client.ts:4`, now `2026-11-18.endive`. Change the SDK, the
  constant and the dashboard endpoint together.
- Each endpoint returns 503 if its signing secret or `STRIPE_SECRET_KEY` is missing.
  Local keys are test-mode only.
- **Events to subscribe.** These are the ones the handler acts on:
  `setup_intent.succeeded`, `payment_method.detached`, `payment_intent.succeeded`,
  `payment_intent.amount_capturable_updated`, `payment_intent.canceled`,
  `payment_intent.payment_failed`, `charge.refunded`, `refund.created`, `refund.updated`,
  `refund.failed`, `transfer.created`, `transfer.reversed`, `checkout.session.completed`,
  `checkout.session.async_payment_succeeded`, `payout.failed` (`apps/bff/src/domains/payment/payment.service.ts:1953`,
  `stripe-webhook.controller.ts:73`). Any other event is accepted and ignored.
- **Retries.** A handler error returns 500, so Stripe sends the event again
  (`stripe-webhook.controller.ts:100`). An event id is processed once.
- **Local testing:** `pnpm --filter @welpco/bff stripe:listen` forwards test events to localhost.
- Refunds and transfer reversals are made by hand in the Stripe Dashboard. The app only records them.

## 5. Scheduled jobs

All but the expiry sweep on Vercel are in-process `@nestjs/schedule` jobs (`apps/bff/src/app.module.ts:39`). Paths are under
`apps/bff/src/domains/`.

| Schedule | Job | If it does not run |
|---|---|---|
| Every 15 minutes | Payments (`payment/payment-capture.scheduler.ts:14`): place holds that are due, cancel accepted bookings with no valid hold 24 hours before start, re-sync stale payment rows, retry receipt captures, retry Stripe Tax records | Bookings accepted more than 72 hours ahead never get a hold and are not cancelled at the deadline. Failed captures stay failed, so no payout. Ledger rows stay excluded as `stripe_tax_pending` |
| Hourly at minute 20 | Recurring series (`booking/booking-series.scheduler.ts:13`) | No new visits, no rate updates, no confirmation reminders; series do not end |
| Every 5 minutes | Booking reminders (`booking/booking-reminder.service.ts:86`) | No reminder one hour before start |
| Every 5 minutes | Request and time-change expiry (`booking/request-expiry.controller.ts`). On Vercel this is the `schedules` entry in `apps/bff/vercel.json`, which needs `CRON_SECRET` and runs on production only | Overdue direct requests read as cancelled, but holds and promo codes are not released, nobody is notified, and time-change proposals stay pending |
| Every 15 minutes | Push receipt clean-up (`notification/push/push-notification.service.ts:113`) | Dead device tokens are kept |
| Hourly at minute 50 | Account erasure (`user-management/users/account-deletion.scheduler.ts:13`) | Deleted accounts keep their personal data past the 30 days; the next run catches up |

- **The jobs run only while a backend process is alive.** Nothing in the repository triggers them
  from outside: no HTTP endpoint and no scheduler configuration. On hosting that stops or freezes
  idle processes they can run late. The owner's decision (2026-12-12) is to keep them as Nest jobs.
- The payment job catches errors separately for each step. A failure is logged and the remaining
  steps still run (`payment/payment-capture.scheduler.ts`).
- Running several instances is safe for holds (row locks and a 20-minute lease,
  `payment/payment.service.ts:697`) and reminders (claim on `reminderSentAt`,
  `booking/booking-reminder.service.ts:122`).
- For a read-only preview check, run `pnpm --filter @welpco/bff stripe:audit` using the backend's
  preview database settings and Stripe test key. It reads a consistent PostgreSQL snapshot, closes
  the connection, then retrieves each locally recorded capture and transfer from Stripe. It compares
  status, currency, gross captured amount, cumulative refunds, successful refund records, transfer
  totals, destinations and reversals. It cannot find Stripe-only objects with no local reference.
  Check the counts. Zero transfers means no transfer was verified. The script exits with code 2
  for differences or failed lookups and 1 for setup errors. Investigate before taking any action.
- `POST bookings/:id/payment/refresh` re-syncs one booking. The separate
  `pnpm --filter @welpco/bff stripe:reconcile-operations` command previews authorization changes
  and counts bookings and transfers. Its `--apply` mode can write records and retry tax operations.
  Applying it to the hosted database is an owner decision.

## 6. Payout runbook

Screen: `apps/admin/app/(dashboard)/payouts/`. Payouts are never automatic. A line is eligible
24 hours after `paymentReleasedAt` (`apps/bff/src/domains/payment/payout-eligibility.ts:6`).

| Step | Endpoint | Notes |
|---|---|---|
| 1. Preview | `GET payouts/upcoming` (`admin.controller.ts:571`) | Shows eligible lines per welper and Connect readiness |
| 2. Clear pending items | `POST payouts/refresh-pending-fees` (`:663`), `GET payouts/tax-failures` (`:600`), `POST payouts/retry-tax` (`:674`) | Lines with an unknown Stripe fee or a missing tax record are excluded until these succeed. Building a batch runs the fee refresh by itself; the tax retry stays manual |
| 3. Build | `POST payouts/batches/build` (`:632`) | The date must be a Monday, the upcoming one or earlier. Status `review`. Building again replaces only a batch still in `review` |
| 4. Change date | `PATCH payouts/batches/:id/date` (`:647`) | Only for a batch in `review` |
| 5. Approve | `POST payouts/batches/:id/approve` (`:685`) | Refused before the payout date, or if no welper in the batch can be paid. A welper whose Stripe account has payouts disabled is left out: their lines go back to `pending` for the next batch and the batch page says how many were left out. Sends one transfer per welper at once; the batch ends `completed`, `partial` or `failed` |
| 6. Export | `GET payouts/batches/:id/export` (`:723`) | CSV for bookkeeping |
| If interrupted | `POST payouts/batches/:id/resume` (`:703`) | Only for a batch left in `executing` with no progress for 10 minutes. See below |

**A transfer failed** (batch `partial` or `failed`; the welper sees "delayed"):

1. Read the error in the backend log and in Stripe, then fix the cause, for example a Connect
   account that is not ready or a platform balance that is too low.
2. Build the next batch. Failed lines without a transfer id go back to `pending` and are included
   (`apps/bff/src/domains/payment/payout-batch.service.ts:281`). The idempotency key prevents a
   double transfer for the same set of lines.

**A batch stays `executing`.** The transfer run was interrupted (crash, deploy or request time
limit). Nothing resumes it automatically.

1. Open the batch in the admin app. Ten minutes after the last recorded progress it shows
   **Resume transfers**; before that the button is hidden and the endpoint refuses.
2. Resume. Welpers already paid are skipped. Stripe is checked for transfers carrying
   `transfer_group` = batch id: one that exists is recorded, not sent again. If Stripe cannot be
   reached, nothing changes and you can retry.
3. The batch ends `completed`, `partial` or `failed`. For `partial` or `failed`, follow the steps
   above. If the result says some transfers should be checked, compare their amounts in Stripe.

The endpoint is `POST /api/admin/payouts/batches/:id/resume`
(`apps/bff/src/domains/payment/payout-batch.service.ts:692`). Do not approve another batch for the
same lines while one is `executing`.

**A bank payout failed** (`payout.failed`). The app only logs it. Follow up in Stripe with the welper.

## 7. Payment problems

- **Capture failed after a receipt.** The booking is `completed` but not `payment_released`; the
  receipt is kept and the customer was notified. The payment job retries every 15 minutes. If the
  card needs authentication, the customer must finish it in the app. Use the payment refresh
  endpoint after any change made in Stripe. No payout is possible until `payment_released`.
- **No valid hold before the service.** `GET bookings?paymentIssue=true` lists accepted bookings with
  a failed, cancelled or action-required authorization (`admin.controller.ts:470`). The payment job
  cancels them 24 hours before start, without a fee.
- **Admin cancel:** `POST bookings/:id/cancel` (`admin.controller.ts:388`). It works for `pending`,
  `accepted` and `in_progress`, never charges a fee and never refunds money already captured.
- **Refund outside a dispute.** Made in Stripe; the webhook lowers the welper's ledger share. If the
  line was already transferred the app only logs it: recover the amount by hand in Stripe.

## 8. Disputes

Screen: `apps/admin/app/(dashboard)/disputes/`. Endpoints: `apps/bff/src/domains/dispute/dispute.controller.ts`.

1. Review the dispute. The booking is `disputed` and its payout line is on hold.
2. Record the decision: `POST /api/disputes/:id/resolution` (`:184`). `warning`, `no_action` and
   `closed` resolve at once; the booking becomes `completed`, or `cancelled` if chosen. If the
   welper had not submitted a receipt yet, "completed" puts the booking back to `in_progress` so
   they can submit it and be paid; "cancelled" releases the card hold.
3. For `refund` or `partial_refund`, the dispute becomes `awaiting_refund`. Issue the refund in the
   Stripe Dashboard for exactly the amount shown, newest charge first. The webhook confirms it and
   resolves the dispute. A refund above the target marks the workflow as an exception: ask a
   developer.
4. If the webhook was missed: `POST /api/disputes/:id/resolution/refund/reconcile` (`:213`).
5. If the welper was already paid, the dispute becomes `awaiting_recovery`. `GET payouts/recoveries`
   (`admin.controller.ts:578`) shows the amount to take back. Reverse the transfer in Stripe, then
   call `POST payouts/recoveries/:transferId/refresh` (`admin.controller.ts:584`).

Admin actions above are written to the audit log: `GET audit-logs` (`admin.controller.ts:560`).
