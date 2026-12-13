# Backlog

Open work only, checked against the code: what is missing, why it matters, where to start. A High /
Medium / Low tag appears only where there is a reason for it. Delete an item when it ships.

## Product features

- **Account deletion: what is kept needs a legal check** (owner decision): the list of kept records and
  the 30 days are in `apps/bff/src/domains/user-management/users/account-deletion.service.ts`. Reviews,
  messages and support tickets written by the person keep their text.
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
- **Block has gaps** (Low, safety): a blocked welper still shows in search and a blocked customer's
  job posts still show in browse (booking and applying are refused), visits generated from a
  recurring series that already exists are not stopped, and admins get no email for a new user
  report. `apps/bff/src/domains/user-management/users/user-block.service.ts`.
- **Chat has no contact-detail filter and no rate limit** (Medium, off-platform payment): the policy in
  `apps/bff/src/common/validators/marketplace-description.validator.ts` is not applied to
  `apps/bff/src/domains/communication/dto/send-message.dto.ts`.
- **Dispute answer has no deadline or reminder** (Low): the other party can answer once while the
  dispute is open, but nothing asks them again and an admin can resolve before they do.
  `apps/bff/src/domains/dispute/dispute.service.ts`.
- **Dispute detail shows an evidence count, not the files** (Medium): the API already returns signed
  links, for the report and for the answer. `apps/web/components/next/screens/disputes/dispute-detail-screen.tsx`.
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

Everything in [mobile phase 5](../docs/mobile-phase-5-plan.md) is open: a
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
- **Reset tokens, lockouts, rate limits and revoked refresh tokens live in one process** (High before
  a second instance): lost on restart, never swept, unbounded.
  `apps/bff/src/domains/user-management/cache/memory-cache.service.ts`.
- **Refresh tokens are not rotated** (Medium): the old token works until it expires. `refreshToken` in
  `apps/bff/src/domains/user-management/auth/auth.service.ts`; design in mobile phase 5, S-D3.
- **Signed uploads have no size limit at storage** (Medium, cost).
  `apps/bff/src/clients/s3/s3-url-presigner.service.ts`.
- **CSP allows `unsafe-inline` and `unsafe-eval`; admin sends no security headers** (Medium).
  `apps/web/next.config.ts:143`, `apps/admin/next.config.ts`.
- **Nothing in the repo deploys or provisions**: `infrastructure/lib` holds empty CDK stacks. Current
  process: [operations](operations.md).

## Money and booking edge cases

Found while documenting the rules in [money](domains/money.md); paths under `apps/bff/src/domains/`.

- **A late fee that cannot be captured is not charged later** (Low): the hold is released, nobody is
  charged or paid, and the notices say so. `payment/payment.service.ts:1409`.
- **No Stripe Tax record for the late cancellation fee** (Medium, tax): tax is charged on the fee but
  no tax transaction is created, because that is tied to a service receipt.
  `payment/stripe-operations.service.ts` (`ensureTaxTransaction`).
- **Cancel after capture, and a refund after transfer outside a dispute, are only logged** (Medium).
  `booking/booking.service.ts:1782`, `payment/welper-payout-ledger.service.ts:324`.
- **`payout.failed` is only logged** (Medium): no notification, no admin flag.
  `payment/stripe-webhook.controller.ts:92`.
- **A refund event interrupted mid-handler can skip the payout adjustment** (Low, money): the refunded
  total is saved before the welper's payout line is reduced, so a retry sees no difference left to
  apply, and the reconcile script reads the same saved total. `syncBookingPaymentFromStripeCharge`
  in `payment/payment.service.ts`.
- **The capture-delay setting does nothing** (Low): capture happens at receipt submission; the admin
  setting and `processDueCaptures` (`payment/payment.service.ts:1717`) are unused.
- **A job whose booking is declined or cancelled becomes `completed`** and cannot reopen (Medium).
  `job-posting/job-status.helper.ts:6`.
- **Dead enum values**: booking `no_show`; dispute `in_review`, `escalated`, `closed` (as a status).

## Engineering risks and chores

- **Payout batch status `approved` is never set** (Medium, money): queries filter on it, but approval
  goes from `review` straight to `executing`. `apps/bff/src/domains/payment/payout-batch.service.ts`;
  runbook in [operations](operations.md).
- **CI runs no end-to-end tests**: `.github/workflows/ci.yml` runs `pnpm check` only. The backend and
  Playwright suites need a database, and CI cannot build one until the migrations item above is fixed.
- **No `migration:create` script**, and `down()` paths are untested. `apps/bff/package.json`.
- **`next-auth` is a beta** (`5.0.0-beta.32`). `apps/web/package.json`, `apps/admin/package.json`.
- **Nest CLI webpack builder is deprecated**; Rspack is the successor. `apps/bff/nest-cli.json`.
- **`packages/ui` has no `sideEffects` field** and about 50 web and admin files import the
  `@welpco/ui` barrel, so it cannot be tree-shaken. `packages/ui/package.json`.
- **Design-lint baseline allows 1,464 findings in 173 files** (1,365 found today), all warnings; it
  may only go down.
  `scripts/check-design-lint.mjs`, `scripts/design-lint-baseline.json`.
- **`pnpm audit` reports low and moderate advisories only**; review them when upgrading.
- **`packages/database` is used only for `BaseEntity`**; the rest of it is dead code.
- **`ErrorCode` exists twice and has drifted**: `apps/bff/src/common/types/error-codes.enum.ts` (22
  codes) and `packages/types/src/domain/error-codes.enum.ts` (25). The backend shares no types with the clients.
- **`pnpm check:design-system` cannot run**: `scripts/check-design-system.mjs:8` throws unless Node is 22;
  the repo pins Node 26. Not part of `pnpm check` or the git hooks.
- **Small fixes**: `.zellij/layouts/welpco-dev.kdl` is git-ignored, so `pnpm dev:zellij`
  (`scripts/dev-zellij.sh`) only works on a machine that already has that file; no LICENSE file.

## Known test failures

- `apps/web/e2e/disputes/dispute-create.spec.ts`: both tests fail on a clean checkout because the
  "report a problem" button is not found (lines 68 and 157). Cause unknown.
- `apps/web/e2e/next-ui/recurring.spec.ts` (test at line 8) fails in a full run and passes alone.
