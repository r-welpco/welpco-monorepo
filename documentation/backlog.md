# Backlog

Open work only, checked against the code: what is missing, why it matters, where to start. A High /
Medium / Low tag appears only where there is a reason for it. Delete an item when it ships.

## Product features

- **Email change is applied at once** (High, account takeover): the address is swapped before the new
  one is confirmed and the old one is not told. `updateAccount` in
  `apps/bff/src/domains/user-management/users/users.service.ts`.
- **Account deletion only deactivates** (High, store and privacy rules): no check for open bookings,
  disputes or payouts, no grace period, no erasure. `deleteAccount` in the same file; design in
  [mobile phase 5](../docs/mobile-phase-5-plan.md), S-D1.
- **No data export** (Medium, Quebec Law 25): no endpoint, no settings entry.
  `apps/bff/src/modules/users/users.controller.ts`.
- **No second factor, social sign-in or magic link** (Low). `apps/web/lib/auth/providers.ts`.
- **No reschedule** (High): changing a time means cancel and rebook, which can cost a fee.
  `apps/bff/src/domains/booking/booking-state-machine.ts`.
- **Pending bookings never expire** (Medium): a request the welper ignores stays pending for ever. Only
  accepted bookings have a deadline job: `apps/bff/src/domains/payment/payment-capture.scheduler.ts`.
- **No slot hold while the booking form is open** (Low): overlaps are refused at submit and at accept,
  so the second customer only sees an error. `countConflicts` in `apps/bff/src/domains/booking/booking.service.ts`.
- **No tips** (Low). No field or flow; payment rules in [money](domains/money.md).
- **Messages and notifications are polled** (Medium): no websocket or SSE, so both lag.
  `apps/web/components/next/lib/chat.ts`, `apps/bff/src/domains/communication/communication.controller.ts`.
- **No message attachments** (Medium): text only. `apps/bff/src/domains/communication/entities/message.entity.ts`.
- **No block or report user** (High, safety): nothing in chat, profiles or admin.
  Start in `apps/bff/src/domains/communication`.
- **Chat has no contact-detail filter and no rate limit** (Medium, off-platform payment): the policy in
  `apps/bff/src/common/validators/marketplace-description.validator.ts` is not applied to
  `apps/bff/src/domains/communication/dto/send-message.dto.ts`.
- **Welper cannot answer a dispute** (High, one-sided decisions): no comment or response endpoint.
  `apps/bff/src/domains/dispute/dispute.controller.ts`.
- **Dispute detail shows an evidence count, not the files** (Medium): the API already returns signed
  links. `apps/web/components/next/screens/disputes/dispute-detail-screen.tsx`.
- **Users cannot report a review** (Medium): admins can delete one, but nothing sends them reports.
  Also missing (Low): welper reply, review photos. `apps/bff/src/domains/review/review.controller.ts`.
- **No reminder to leave a review** (Low): the completion email carries the link, nothing follows up.
  Pattern to copy: `apps/bff/src/domains/booking/booking-reminder.service.ts`.
- **No lifecycle emails** (Medium, activation): nothing for an abandoned sign-up, unfinished setup or a
  dormant account. Existing jobs: reminders, series, push, payments (`@Cron` in `apps/bff/src`).
- **Notifications are never pruned** (Low): the table only grows.
  `apps/bff/src/domains/notification/notification.service.ts`.

## Dual-role accounts

A welper can already switch to customer mode. The other direction is not built.

- **No upgrade endpoint** (High, cheapest source of new welpers): add
  `POST /api/profiles/me/upgrade-to-welper`. It sets account type and selected role to welper, creates
  the welper profile, bumps `authVersion` and leaves `signupCompleted` alone. Pattern:
  `apps/bff/src/domains/user-management/auth/signup-orchestrator.service.ts`.
- **No "Start offering services" entry for customers**, and no bio step in the setup checklist.
  `apps/web/components/next/shell/shell.tsx`, `apps/mobile/src/features/role-switch/use-role-switch.ts`.
- **After the upgrade, check**: customer bookings stay visible in customer mode, welper-only screens
  are hidden there, and reviews for both sides of one person display sensibly.

## Shareable welper profile

Portfolio, handle, share cards, view counts and the share screen exist. Still missing:

- **Profiles are not indexable** (Medium): `apps/web/app/robots.ts` disallows `/welper` and `/w`. Needs
  a per-profile opt-in; rules in the [SEO plan](../docs/seo-and-ai-discovery-plan.md).
- **Verified job photos and before/after pairs**: portfolio photos have no booking link.
  `apps/bff/src/domains/profile-management/entities/welper-portfolio-photo.entity.ts`.
- **Review quote cards and milestone graphics**: only the profile card exists. `apps/web/app/api/share-card`.
- **Print files** (business card, "scan to book" poster).
  `apps/web/components/next/screens/share/share-screen.tsx`.
- **Repeat-client rate and bookings per shared link**: only job and view counts exist.
  `apps/bff/src/domains/profile-management/welper-profile/welper-profile-aggregates.service.ts`.
- **Intro video and per-welper FAQ** (Low). Nothing exists; both need moderation like portfolio photos.

## Mobile

Everything in [mobile phase 5](../docs/mobile-phase-5-plan.md) is open: real account deletion, a
minimum-version check, refresh-token rotation, over-the-air updates (`expo-updates` is not installed),
crash reporting switched on, an Android pass, Maestro smoke tests, CI and the store paperwork.
Later scope (marketplace, offerings, earnings) is in the [mobile plan](../docs/mobile-app-plan.md).

- **No EAS build has been made**: `apps/mobile/eas.json` is untested, and push and app links have
  never run on a real device.
- **French copy written for the app needs a native review**: `apps/mobile/src/i18n/messages/mobile/`.

## SEO and discovery

Everything in the [SEO plan](../docs/seo-and-ai-discovery-plan.md) is open: one canonical origin with
language alternates, category slugs and a public catalog endpoint, service and city landing pages
(only where at least three welpers exist), server-rendered indexable profiles for eligible adults,
crawler rules with `/llms.txt`, and Search Console, Bing and IndexNow.

- **Sitemap dates are fixed**: `apps/web/app/sitemap.ts:52` sets `LAST_MODIFIED = "2026-04-24"` for
  every non-blog page, including `/search` (line 42), which is declared as changing daily.

## Production hardening

- **A new database cannot be built from migrations** (High): the replay stops in
  `20260723000001-AddSpanishTutoringAndBasketballLessons.ts:152` ("source subcategory French Tutoring
  has no service_questions"); it expects seeded data. `apps/bff/src/domains/content-management/migrations/`.
- **Certn webhook signature does not follow Certn's scheme** (High): it reads `x-certn-signature` and
  hashes re-serialised JSON, not the raw body with a timestamp.
  `apps/bff/src/domains/safety-verification/certn-webhook.controller.ts:32`.
- **Background-check webhook marks an order paid without checking `payment_status`** (High, delayed
  payment methods). `handleCheckoutSessionCompleted` in
  `apps/bff/src/domains/safety-verification/background-check-payment.service.ts`.
- **Reset tokens, lockouts, rate limits and revoked refresh tokens live in one process** (High before
  a second instance): lost on restart, never swept, unbounded.
  `apps/bff/src/domains/user-management/cache/memory-cache.service.ts`.
- **Refresh tokens are not rotated** (Medium): the old token works until it expires. `refreshToken` in
  `apps/bff/src/domains/user-management/auth/auth.service.ts`; design in mobile phase 5, S-D3.
- **No trusted-proxy setting** (High behind a load balancer): IP-keyed limits would see one address
  for everyone. `apps/bff/src/main.ts`.
- **Request bodies are logged** (High, privacy): only credential fields are redacted, so messages,
  dispute text and Certn payloads reach the logs. `apps/bff/src/common/interceptors/logging.interceptor.ts`.
- **Signed uploads have no size limit at storage** (Medium, cost).
  `apps/bff/src/clients/s3/s3-url-presigner.service.ts`.
- **CSP allows `unsafe-inline` and `unsafe-eval`; admin sends no security headers** (Medium).
  `apps/web/next.config.ts:143`, `apps/admin/next.config.ts`.
- **Geocode concurrency cap can be bypassed** (Low). `apps/bff/src/domains/geocode/rate-limiter.service.ts:33`.
- **Email codes are globally unique with no retry on collision** (Low).
  `apps/bff/src/domains/user-management/auth/email-verification.service.ts:47`.
- **Nothing in the repo deploys or provisions**: `infrastructure/lib` holds empty CDK stacks. Current
  process: [operations](operations.md).

## Money and booking edge cases

Found while documenting the rules in [money](domains/money.md); paths under `apps/bff/src/domains/`.

- **A late fee that cannot be captured is not charged later** (Low): the hold is released, nobody is
  charged or paid, and the notices say so. `payment/payment.service.ts:1409`.
- **No Stripe Tax record for the late cancellation fee** (Medium, tax): tax is charged on the fee but
  no tax transaction is created, because that is tied to a service receipt.
  `payment/stripe-operations.service.ts` (`ensureTaxTransaction`).
- **The customer who cancels gets no notice** (Medium): only the other side is notified, so a customer
  charged the late fee receives no email about it. The `customer_self_free` and `customer_self_late`
  emails exist but are never sent. `booking/booking.service.ts` (`cancel`, `notifyUserId`).
- **One welper who cannot be paid blocks the whole batch** (Medium, operations): building includes
  welpers whose Stripe account has payouts disabled, approval is then refused for everyone, and no
  admin action removes one welper from a batch. `payment/payout-batch.service.ts` (`approveAndExecute`).
  The admin page calls this "Connect missing" and still shows the warning on a completed batch.
- **The Stripe fee of a second payment needs the manual refresh** (Low, operations): the fee is not
  known when the charge succeeds, so the payout line waits as `stripe_fee_pending` until an admin
  runs "refresh pending fees" (runbook step 2). Nothing does it automatically.
- **Cancel after capture, and a refund after transfer outside a dispute, are only logged** (Medium).
  `booking/booking.service.ts:1779`, `payment/welper-payout-ledger.service.ts:324`.
- **`payout.failed` is only logged** (Medium): no notification, no admin flag.
  `payment/stripe-webhook.controller.ts:89`.
- **A refund event interrupted mid-handler can skip the payout adjustment** (Low, money): the refunded
  total is saved before the welper's payout line is reduced, so a retry sees no difference left to
  apply, and the reconcile script reads the same saved total. `syncBookingPaymentFromStripeCharge`
  in `payment/payment.service.ts`.
- **The payment job runs five steps in one `try`** (Medium): an early error skips the rest until the
  next run. `payment/payment-capture.scheduler.ts:16`.
- **The capture-delay setting does nothing** (Low): capture happens at receipt submission; the admin
  setting and `processDueCaptures` (`payment/payment.service.ts:1717`) are unused.
- **Search price filter uses the welper rate, results show the customer rate** (x 1.25) (Medium).
  `service-discovery/service-discovery.service.ts:380`, `:574`.
- **Deleting a review as admin does not recompute the welper's stored rating** (Medium).
  `user-management/admin/admin.service.ts:1150`.
- **A job whose booking is declined or cancelled becomes `completed`** and cannot reopen (Medium).
  `job-posting/job-status.helper.ts:6`.
- **Dead enum values**: booking `no_show`; dispute `in_review`, `escalated`, `closed` (as a status).

## Engineering risks and chores

- **Payout batch status `approved` is never set** (Medium, money): queries filter on it, but approval
  goes from `review` straight to `executing`. `apps/bff/src/domains/payment/payout-batch.service.ts`;
  runbook in [operations](operations.md).
- **No CI**: there is no `.github` folder, so checks run only in local git hooks.
- **Non-UUID welper id returns 500**: `GET /api/search/welpers/:welperId` has no `ParseUUIDPipe`
  (same for `/reviews` and `/view`). `apps/bff/src/domains/service-discovery/service-discovery.controller.ts:77`.
- **No `migration:create` script**, and `down()` paths are untested. `apps/bff/package.json`.
- **Admin assumes a 15-minute access token** instead of reading `exp`. `apps/admin/lib/auth/config.ts:51`.
- **`next-auth` is a beta** (`5.0.0-beta.32`). `apps/web/package.json`, `apps/admin/package.json`.
- **Nest CLI webpack builder is deprecated**; Rspack is the successor. `apps/bff/nest-cli.json`.
- **`packages/ui` has no `sideEffects` field** and about 50 web and admin files import the
  `@welpco/ui` barrel, so it cannot be tree-shaken. `packages/ui/package.json`.
- **Design-lint baseline allows 1,464 findings in 173 files** (1,414 found today), all warnings; it
  may only go down.
  `scripts/check-design-lint.mjs`, `scripts/design-lint-baseline.json`.
- **Nine Expo entries in `minimumReleaseAgeExclude`** are temporary; remove them once the packages
  are a day old. `pnpm-workspace.yaml`.
- **`pnpm audit` reports low and moderate advisories only**; review them when upgrading.
- **`packages/database` is used only for `BaseEntity`**; the rest of it is dead code.
- **`ErrorCode` exists twice and has drifted**: `apps/bff/src/common/types/error-codes.enum.ts` (22
  codes) and `packages/types/src/domain/error-codes.enum.ts` (25). The backend shares no types with the clients.
- **`pnpm check:design-system` cannot run**: `scripts/check-design-system.mjs:8` throws unless Node is 22;
  the repo pins Node 26. Not part of `pnpm check` or the git hooks.
- **Two admin test files are never run**: `apps/admin/lib/payout-dates.spec.ts` and
  `promo-expiry.spec.ts` use `node:test`, but the admin app has no `test` script.
- **Small fixes**: `WEB_PORT=8080` in `.env.example:37` (web runs on 8081); a hard-coded home path in
  `.zellij/layouts/welpco-dev.kdl`, patched by `sed` in `scripts/dev-zellij.sh`; no LICENSE file;
  `packages/email` still has a `smoke:mailhog` script (the mail service is Mailpit).

## Known test failures

- `apps/web/e2e/disputes/dispute-create.spec.ts`: both tests fail on a clean checkout because the
  "report a problem" button is not found (lines 68 and 157). Cause unknown.
- `apps/web/e2e/next-ui/recurring.spec.ts` (test at line 8) fails in a full run and passes alone.
