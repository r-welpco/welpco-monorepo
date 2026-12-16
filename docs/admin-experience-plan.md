# Welpco Admin experience plan

**Admin UI and UX closeout · December 16, 2026 · [Final review](admin-phase-12-review.md)**

An operator opening Welpco should know what needs attention, understand the consequences of a decision, and finish a case without losing their place. Design for a full shift on a laptop and a quick intervention on a phone.

The baseline comes from a browser review with synthetic data at 1366 × 850 and 390 × 844, plus source inspection. Targets below are proposed acceptance criteria. Production usage, task times and the incidence of historical issues are unknown.

## The experience to build

Imagine opening **Today** on a Monday morning. An escalated dispute appears first. Its detail view explains the escalation and why resolution is unavailable. Back on Today, two open disputes need a decision. Choose **Review 2 cases**. The oldest eligible case opens beside the list, with the booking, both accounts of what happened, and the payment history together. The operator can check a receipt without losing their place.

For a partial refund, the review step reads **Record a CA$25.00 refund decision**. It names the booking outcome, shows what the customer will see, and explains that the refund still needs to be issued in Stripe. After saving, the case moves to **Waiting for Stripe**. The operator chooses **Review next case** or returns to the same filtered list. A second operator who opens this case sees the pending decision immediately.

This is the first complete journey to design and test. Reuse its navigation and feedback patterns for background checks, booking issues, moderation and payouts. Each queue keeps its own business rules.

### First three screens

| Screen | First thing the operator sees | Main action | What stays in context |
|---|---|---|---|
| Today | Urgent work ordered by consequence, then time waiting | Review the highest-priority queue | Freshness, next payout, other queues |
| Disputes | Selected view, count, subject, people, amount and age | Open the next case | Search, filters, sort and position |
| Case | What happened, what is blocked and the two accounts side by side on wide screens | Review a decision when allowed, otherwise inspect the required follow-up | Evidence, receipt, payment history and return to queue |

### Design decisions

| Area | Decision |
|---|---|
| Visual identity | Use Welpco forest green for the primary action and selection, warm off-white surfaces in light mode, charcoal in dark mode, Geist typography and restrained dividers. Follow the system theme initially and remember an explicit choice. |
| Hierarchy | Give one action visual priority. Put the case subject, people and consequence above technical metadata. Use amber for waiting, red for urgent failures and explicit labels alongside colour. Keep IDs copyable. |
| Data density | Use 14–16px working text, tabular amounts aligned right, and separate date and time with the relevant zone. Prefer a single readable list to nested cards. Keep secondary details one step away. |
| Desktop | Compact collapsible navigation, persistent search, clear page title and a list beside the selected record when space permits. Give complex evidence and financial reviews a full page. |
| Phone | A compact header with menu and search, filters in a sheet, summary rows that open a full-screen record. Keep the next action reachable without covering content or keyboard focus. |
| Feedback | Keep money and account outcomes visible inline. Use transient feedback only for low-risk actions such as copying a reference. Distinguish loading, no results, no work, stale data and failed requests. |

Use the [Welpco design principles](../documentation/design.md) and the existing Radix and `@welpco/ui` foundations. Keep admin-specific patterns in `apps/admin`. Promote a component to the shared library when another consumer needs it. Preserve the customer and Welper interfaces.

## Delivery order

### Phase 0 · Correct decisions and protect private information

Ship these fixes independently of the redesign. Start with failing regression tests and the smallest safe changes to the existing screens and backend.

| Work | Acceptance test |
|---|---|
| **0.1 Separate staff notes from cancellation reasons.** Use a neutral participant-facing reason by default. Keep staff text private through immediate cancellation and delayed Stripe reconciliation. | Enter a unique test phrase. Verify it remains in the authorized admin record and never appears in participant responses, booking details or notifications on either path. Check pending decisions created before deployment. Assess historical exposure separately before any data repair. |
| **0.2 Make refund intent explicit.** Offer Full and Partial. Only Partial accepts an amount. Clear stale inputs on switching. Show the remaining refundable balance from the server, currency, booking outcome and Stripe steps before confirmation. | With CA$105 captured and CA$20 already refunded, full means CA$85. Partial CA$25 means exactly 2,500 cents. Reject zero, excess precision and over-balance amounts. A stale balance forces a new review. Double submission records one decision. No success state claims money moved before confirmation. |
| **0.3 Correct dispute states.** Give escalated, withdrawn, closed, pending refund and pending recovery distinct guidance. Preserve server rules on which states may be resolved. | Every supported state has an explicit label and permitted next step. An escalated case never shows a resolved banner. If no transition is authorized, show who needs to act and keep the case visible. Confirm escalation policy before enabling any new transition. |
| **0.4 Repair navigation.** Send tax failures to the affected rows in Payouts. Verify each dashboard shortcut. Preserve the originating filters, page, sort, selected row and scroll position. | Open a case on page two and return by both browser Back and the in-app link. Focus returns to the same row or the nearest remaining row. A direct link without history falls back to the appropriate list. |

Start in the [resolution form](../apps/admin/app/(dashboard)/disputes/[id]/resolution-form.tsx), [case page](../apps/admin/app/(dashboard)/disputes/[id]/page.tsx), [dispute service](../apps/bff/src/domains/dispute/dispute.service.ts), [Stripe reconciliation](../apps/bff/src/domains/payment/stripe-operations.service.ts) and [dashboard](../apps/admin/app/(dashboard)/dashboard-live.tsx).

**Release gate.** Pass both cancellation paths, the refund matrix and all status and navigation regressions using isolated data. Keep protective server changes in place if a visual change is rolled back.

### Phase 1 · Establish the workspace

- Prototype Today, a filtered dispute list and a selected case together at phone and laptop widths. Test keyboard navigation and long content before spreading the layout across routes.
- Update the [shell](../apps/admin/components/admin-shell.tsx), theme, page headers and sign-in experience. Keep existing URLs and the maintained [navigation groups](../apps/admin/lib/admin-nav.ts). Replace the 306px mobile navigation block with a header of at most 64px at 390px width.
- Add a visible search button and ⌘K / Ctrl+K for destinations, supported user lookups and direct booking references. Show record type and identifying context before navigation. Keep results within existing admin permissions.
- Document the reusable controls, status labels and feedback states in Storybook where shared. Exercise app-specific compositions in the running admin app.

**Release gate.** Reach every maintained section with keyboard alone. Escape closes overlays and restores focus. Both themes work at 360, 390, 768 and 1366px, at 200% zoom and with reduced motion.

### Phase 2 · Make Today actionable

- Keep the dashboard at `/`. Lead with urgent work, then work waiting on another party, then routine follow-up. Show the next payout and a compact marketplace summary alongside the queue on wide screens.
- Label each queue with its record count, reason, oldest waiting time when available and a specific action. Never add overlapping queues into a misleading total. Show update time and retry per failed section.
- Move detailed category breakdowns and historical analysis behind links to Reports. Add trend comparisons only where equivalent time periods and definitions exist.
- Pilot **Today → Open disputes → Case → Review decision → Back to queue** with the corrected Phase 0 form. Test the read-only escalated path separately. Allow explicit next-case navigation. Keep records stable while the operator reads or types.

**Release gate.** With an empty, busy and partially unavailable dashboard, operators can distinguish urgent work from missing data. Each shortcut opens the matching records in one action. A refresh cannot silently replace a case under review.

### Phase 3 · Make finding records fast

- Start with Users and Bookings. Replace the permanent filter wall with search, common views, removable active filters and a More filters sheet. Keep meaningful sort and pagination state in the URL. Keep sensitive searches out of persisted preferences.
- Show identity, status, relevant date and next action first. Group onboarding checks into one readable summary. Keep row actions visible on laptops. Use compact phone summaries and retain full detail on demand.
- Add named views for common tasks such as Failed checks and Payment issues. Introduce custom saved views and column preferences only after validating recurring operator needs. Preserve existing export scope and label it explicitly.

**Release gate.** Find a booking by reference or a user by email without navigating through unrelated sections. Open and close a preview without losing context. At 1366px, the primary row action is visible without sideways scrolling.

### Phase 4 · Connect users, bookings and jobs

- Give each profile an identity summary, onboarding blockers, account status, linked bookings, payment history and relevant audit events. Load deeper history on demand.
- Put service, participants, schedule, payment status and the next step at the top of booking details. Use a chronological timeline for exceptions, changes and evidence. Connect jobs to related bookings where the relationship exists.
- For sensitive account changes, preview who is affected, require the applicable reason and display the recorded result.

**Release gate.** Trace a failed booking to its people, payment issue and related dispute, then return to the original record without copying IDs between pages.

### Phase 5 · Finish case management and payouts

- Bring participant accounts, evidence, activity and financial consequences into the case workspace. Keep the decision summary visible while reviewing evidence. Protect unsaved work when switching cases.
- Organize payouts by what is eligible, what is blocked and why, what needs approval, and what has transferred. Show batch totals, exclusions, payout date and destination readiness before approval.
- Revalidate financial state before a decision. When another operator acts, explain the change and require fresh review. On an uncertain network result, retrieve the recorded outcome before offering another attempt.

**Release gate.** Exercise partial recovery, pending Stripe confirmation, duplicate clicks, concurrent review and a failed request after submission. Verify the operator can distinguish recorded, pending, failed and completed outcomes and trace each decision in the audit log.

### Phase 6 · Complete the maintained sections

Apply proven patterns to reviews, portfolio moderation, promo codes, reports and audit logs. Preserve the reports page’s question-led grouping. Review the older support, content, category, question, notification, referral and settings routes individually before adding them to navigation. Record a keep, revise or retire recommendation for each.

**Release gate.** Every maintained destination supports deep links, keyboard access, useful empty and failure states, and a reliable route back. Account for every older route before changing its visibility.

#### Older routes reviewed in Phase 6

These recommendations cover the existing pages. Navigation stays unchanged. Keep means the workflow has a distinct purpose and can retain its current structure. Revise means it needs a workflow change before wider use. There is no evidence yet for retiring a route.

| Route | Recommendation | Finding and next step |
|---|---|---|
| `/support-tickets` | Revise | Preserve filters for status and priority on return from a ticket. Make ownership visible when triaging. |
| `/support-tickets/[id]` | Revise | Protect drafts when incoming ticket data refreshes the assignment and internal notes form. |
| `/content` | Revise | Load the three collections independently so one failure cannot hide the other two. |
| `/content/static/new`, `/content/static/[id]` | Revise | Show a preview and the version that will be published before changing a public page. |
| `/content/faq/new`, `/content/faq/[id]` | Keep | Category, order and active state support a focused FAQ editor. Return to the same category after saving. |
| `/content/marketing/new`, `/content/marketing/[id]` | Revise | Show where a phrase appears and preview its context before activation. |
| `/categories` | Revise | Show the parent and child hierarchy and offer deactivation before deletion. |
| `/categories/new`, `/categories/[id]` | Revise | Preview the parent path and show dependent categories and usage before removal. |
| `/questions` | Revise | Include category usage and sort order in the list. |
| `/questions/new`, `/questions/[id]` | Revise | Preview the input type and ordered choices. Explain the effect of changing or deleting a question already in use. |
| `/notifications` | Keep | Channel, category and read state answer a separate question from email delivery. Let staff expand clipped messages. |
| `/referrals` | Keep | Retain the referrer, recipient and reward history together. Distinguish unavailable totals from zero rewards. |
| `/settings` | Revise | Show current and proposed payment capture delays in minutes, require confirmation and record the change in audit history. |

### Phase 7 · Refine the workspace and verify recovery

The [Phase 7 UX audit](admin-phase-7-audit.md) records the findings, before and after request counts, access safeguards and remaining pilot checks.

**Release gate.** Verify administrator review, recovery after a lost response or expired session, record search, filtered return, time zones outside Ontario and cancellation during large exports. Confirm the task-time targets with staff before claiming them.

### Phase 8 · Support tickets and customer service

Staff can enter from Today, the Operations menu, global search, an account or a booking. The inbox opens on active requests, with high priority first and the oldest request first within each priority. Account history includes both requests from the account and reports about the account. Use the requester and reported account labels to distinguish the two.

- Assign an active administrator, change priority or status and save a private handoff note. Saving or closing a ticket never sends a message.
- Preview a reply with the original requester shown. Sending records one in-app system notification and a copy in ticket history. Inactive accounts and disabled in-app system notifications block delivery. The reported account receives nothing. Email, SMS, push and two-way chat are outside this workflow.
- Drafts survive in-app navigation in the same tab. Refreshing or signing out clears them. After an uncertain response, check the latest version before retrying. Compare conflicting edits with the saved version, then keep or discard the draft.
- Staff can open the ticket activity log. New audit entries record changed fields or a reply reference. Private note text and reply text stay out of audit entries. Customer ticket history contains public reply text and time only for each reply.

**Rollout.** Apply the [support reply migration](../apps/bff/src/domains/dispute/migrations/20261215000001-SupportTicketReplies.ts) before updating the BFF. Deploy the admin client with the API change, since updates and replies require the current ticket revision. Include the native inbox display change so longer replies remain readable. A rollback that drops the reply table loses history.

**Verification.** The [browser scenarios](../apps/admin/e2e/support.spec.ts) use a local API fixture. The [PostgreSQL integration tests](../apps/bff/test/support-tickets.e2e-spec.ts) exercise permissions, stale writes, notification preferences, recipient isolation and redacted audit history.

### Phase 9 · Visual hierarchy and scanning

The [preview UI audit](admin-phase-9-audit.md) compares desktop and mobile layouts. Prioritize urgent work on Today, align records for comparison, separate payment and schedule context, and make navigation and empty states easier to read. Preserve existing actions, permissions, filters, API contracts and financial workflows.

### Phase 10 · Working through a record

The [Phase 10 walkthrough](admin-phase-10-review.md) follows the path from a preview into a record, across connected accounts and into case review. Keep identity and financial context legible while navigating. Test the inside of sheets as well as the page, preserve keyboard focus and keep the existing confirmation steps.

### Phase 11 · Design system consolidation

The [admin design system guide](admin-design-system.md) describes how the maintained workspace shares colors, spacing, controls, queue views, status badges, calendar dates and result states. The same patterns apply to dialogs and full pages. Keep page-specific CSS focused on layout.

### Phase 12 · Final UX audit

The [final review](admin-phase-12-review.md) closes the UI and UX work across the maintained workspace. It records the preview walkthrough, accessibility checks, remaining limits and automated regression coverage. The delivery sequence below is historical. Use the regression checks when changing an existing workflow.

## Data and scope decisions

| Need | Delivery boundary |
|---|---|
| Refund accuracy and private notes | Make narrowly scoped changes to dispute and payment contracts where necessary. The server owns permissions, monetary calculations and allowed transitions. Preserve Stripe’s existing execution workflow. |
| Queue age, payout impact and trends | The [dashboard snapshot](../apps/admin/lib/services/admin-dashboard-service.ts) supplies aggregate counts. Add only the missing summary fields needed for validated queues. Never infer wait time from a generic update timestamp. |
| Search and readable names | Begin with existing [user](../apps/admin/lib/services/admin-users-service.ts) and [booking](../apps/admin/lib/services/admin-booking-service.ts) lookups. Add server-side name or phone search and participant summaries only when supported. Avoid fetching a profile per table row. |
| Delivery scope | Keep Next.js, Radix, TanStack Query and the admin API client. No framework migration, new search infrastructure, role redesign or payout automation is planned. |

## Operator validation targets

The usability targets below require staff observation. Browser checks cover layout and navigation. They cannot establish decision accuracy or real task times.

| Operator task | Target |
|---|---|
| Recognize the most urgent actionable queue | Within 5 seconds of seeing the loaded dashboard |
| Find a known booking or account | Within 10 seconds from any maintained page |
| Return to a filtered list | One action, no lost filters or position |
| Review a refund | Every test operator can state the amount, booking outcome, recipient-visible text and remaining Stripe step before confirming |
| Triage on a phone | First urgent item visible at 390 × 844 without scrolling. No page-level horizontal overflow at 360px |

### Verification in every phase

1. Run the admin lint, type-check, test and build scripts with `pnpm --filter @welpco/admin`. Run affected BFF tests for contract changes. Use isolated services and simulated Stripe responses.
2. Run the admin Playwright suite for the critical journeys. Capture desktop and mobile screenshots in both themes. Include empty results, slow responses, session expiry and recoverable errors.
3. Run `pnpm --filter @welpco/design-system test:a11y` for shared stories. Manually check keyboard order, focus return, screen-reader announcements, contrast and zoom in the actual app.
4. Release by workflow. Compare against the baseline, review regressions and keep existing deep links working before extending the pattern to the next section.

### Original delivery sequence

1. Isolate private notes and test both cancellation paths. Release this protection independently.
2. Correct full and partial refunds, including server validation and the confirmation screen.
3. Fix dispute state messages, tax links and list restoration.
4. Review the three-screen pilot in both themes with the same test cases. Begin the shell rollout once the pilot passes the navigation and accessibility checks.
