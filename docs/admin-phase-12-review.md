# Admin UX closeout · Phase 12

December 16, 2026

The baseline is [Phase 11 on preview](https://github.com/r-welpco/welpco-monorepo/actions/runs/49851816385). Phase 12 keeps the existing workflows, permissions and data contracts.

## Findings and fixes

| Observed friction | Change and verification |
| --- | --- |
| A short scroll survived the transition from a booking to a participant. On a 320 × 568 screen, the first return link started at y=38 behind a 60px toolbar. | Start explicit record transitions at the top. The link now starts at y=76. Preserve fragment destinations, browser history and the queue’s own restoration logic. |
| The enabled sign-in button had 3.15:1 text contrast in light mode. The form also made the shortest phone page taller than its viewport. | Use the workspace action colors and scale the top gap with available height. The 320 × 568 page fits and the contrast check passes in both themes. |
| A long date moved Refresh and the update time below Today. | Abbreviate the date and place the action beside it. At 320px the first queue moved from about y=230 to y=168. |
| The search dialog lost height to spacing on short screens. Several search hints ended mid-word. | Give the short-window rules precedence and tighten the result rows. At 667 × 375 four destinations fit in full, up from three. Shorten prompts in global search, Bookings, Support and Reports. |
| Job postings repeated the page title and pushed Export CSV onto another row. | Keep a short count beside the export action. The first job link moved up 39px at 320px. |

## Walkthrough

A local production build used the deployed preview API after administrator sign-in. The browser harness allowed local access to preview GET responses. No origin policy changed and no business changes were submitted.

- Checked Today, Users, Bookings, Jobs, Disputes, Support tickets, Reviews, Portfolio, Promo codes, Reports, Audit log and Payouts in light and dark themes. Inspected sign-in, search, navigation, previews, account management, payment details, dispute decisions and promo creation without saving.
- Started in the open disputes queue, opened a case, followed the booking and customer, and returned through the same records. The original filter and focused row were restored at 320, 390, 667, 1024 and 1366 CSS pixels.
- Checked reflow at narrow widths, including 320px and 640px, plus short landscape windows. Browser emulation covers layout and keyboard behavior. Physical devices, assistive technology and timed staff studies were outside this review.
- Used isolated fixtures for state changes, failure recovery and records absent from preview. The [workspace tests](../apps/admin/e2e/workspace.spec.ts) cover the compact header and keyboard search. The [connection tests](../apps/admin/e2e/connections.spec.ts) cover sticky toolbar clearance and filtered returns.

## Verification

- All 92 admin browser tests, 15 admin unit tests and 503 design system Storybook tests passed.
- Automated axe checks for WCAG 2.0 and 2.1 A and AA reported no violations in the final sampled states. No page or dialog overflowed horizontally. Automated coverage is partial.
- The production build, TypeScript, ESLint and design lint passed. ESLint retained three existing warnings in the legacy question assignment manager. Design lint reported no baseline increases.
