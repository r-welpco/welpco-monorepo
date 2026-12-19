# @welpco/admin

Admin app (Next.js). Runs on http://localhost:8082. Admin accounts only.

```bash
pnpm --filter @welpco/admin dev    # or `pnpm dev:admin` from the repo root for admin + backend
```

- Setup and environment variables: [documentation/development.md](../../documentation/development.md)
- Structure and authentication: [documentation/architecture.md](../../documentation/architecture.md)

## Workspace

Use ⌘K or Ctrl+K from any signed-in screen to find a section, a user by
name, email, phone, Welper handle or ID, or a booking by full ID. Arrow keys select a result, Enter
opens it and Escape returns focus. Lookups use the existing admin API.
The appearance menu follows the system until you choose Light or Dark.

The dashboard, dispute queue and case detail are the responsive pilot.
Keep destinations in [admin-nav.ts](lib/admin-nav.ts) so search and both
navigation layouts stay in sync. The [shared status badge stories](../design-system/stories/Platform/DisputeResolution/dispute-status-badge.stories.tsx)
cover the case states. Test the complete workflows in the admin app.

## Today

Queue counts can overlap. The age on a dispute queue measures time since the
oldest case was filed, as of the dashboard update. Open cases are ordered by
filing time. Next case follows the order of the page you opened and stops at
the end of that page. Returning to the queue restores the filter and row.

Deploy the BFF first for oldest filing dates, oldest-first open disputes and
the read-only payout exceptions list. The dashboard skips the category rollup.
Open Reports → Welpers by service category to load it on demand.

## Workspace and dispute tests

Run the browser suite with a local Next.js server and synthetic API responses. It uses
ports 38981 and 38982 and shares the web workspace's Chromium installation. Stop the
admin dev server first so the test server can use the Next.js development directory.

```bash
pnpm --filter @welpco/web test:e2e:install  # once
pnpm --filter @welpco/admin test:e2e
```

Deploy the BFF changes before the updated admin. Refund decisions require the latest
balance and currency from the admin-only preview endpoint. An older client must reload
the updated admin to record refunds. Recording a decision does not issue a Stripe refund.
