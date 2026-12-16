# Admin UX audit · Phase 7

December 15, 2026

## Findings and changes

I reviewed the maintained workspace starting from Today, then followed the paths staff use to find an account, investigate a case, check a financial record and grant access. I repeated the walkthrough at phone width with a Vancouver browser clock. This exposed two mislabeled times that looked correct in Toronto.

| Priority | What went wrong | Change and verification |
|---|---|---|
| High | A single submission created an active, email-verified administrator. The endpoint accepted a plain object without the registration credential checks. | Require an explicit review of the recipient and access level in the UI. Reuse the registration email and password validators on the server. A lost response leads to an account lookup before a retry. Browser writes were intercepted. The backend validation tests exercise accepted and rejected inputs. |
| High | The API could reject a session that the login redirect still considered active. Some lists offered only a retry or kept actions visible. | End the browser session before opening sign-in on the same origin. Verify expired Users and Promo codes hide unavailable actions and reach the login form. Keep a retry for transient failures. |
| High | Audit history and promo expiry promised Toronto time while rendering the browser clock. | Pin these two displays to Toronto. With the Vancouver clock, the December audit event changed from 08:00 to 10:00 and the April expiry from 08:00 to 11:00. Other local timestamps retain their zone suffix. |
| High | Opening a filer or booking from a dispute lost the filtered return path. Repeated links made focus ambiguous. | Remember the originating link and restore its row, page and filters. Next case skips auxiliary links. A missing record now offers a way back to the list. |
| Medium | Every tab read “Welpco Admin”. Long lists on phones lost their section identity. | Label tabs by destination and use a short reference on detail pages. Keep personal names and email subjects out of tab titles. The toolbar shows the section and a keyboard-accessible return to the top after scrolling. |
| Medium | Search mixed destinations and record types. A failed lookup required editing the query, and the first six matches could hide the desired account. | Add search scopes, same-site record link paste, retries, cancellation of obsolete lookups and access to the filtered list. A booking reference with eight hex characters goes directly to booking search. Choose Users for an email fragment that looks like a reference. |
| Medium | Background route requests grew with the number of visible links. Long exports offered no progress or cancellation. | Keep prefetch for the leading urgent queue, limit it on repeated links, and offer progress and cancellation during paged export. The test stops the download after the first page, then verifies the 2,500-row result on retry. |

## Background requests

The table counts browser requests with the Next.js `_rsc` parameter during a fresh visit to each route, through 330 ms after the main landmark appeared and font readiness. I used a local production build and synthetic data in Chromium. This is a single paired observation. Request count varies with timing and cache state. It does not establish page-load speed or staff task times.

| Route | Desktop before | Desktop after | Phone before | Phone after |
|---|---:|---:|---:|---:|
| Today | 40 | 3 | 23 | 3 |
| Users | 38 | 0 | 10 | 0 |
| Bookings | 27 | 0 | 6 | 0 |
| Disputes | 41 | 0 | 17 | 0 |
| All 16 sampled destinations combined | 475 | 42 | 153 | 38 |

The sample included Today, Users, Bookings, Jobs, Disputes, Payouts, a detail page for each of those five lists, Reviews, Portfolio, Promo codes, Reports and Audit log. Disabling speculative requests can move some work to the first click. Check navigation latency on the deployment network during the pilot.

## Verification results

All 75 browser tests passed on the local production build, including 12 new [Phase 7 tests](../apps/admin/e2e/refinement.spec.ts). They cover repeated filer links, invalid and confirmed administrator creation, uncertain responses, stale sessions, search cancellation, pasted links, error recovery, missing records, Toronto time and a paged export. The fixture API intercepted changes. No production account, payout or moderation action was submitted.

I reviewed the workspace in Chromium at 1366 px and with touch emulation at 390 px. The suite also covers 360 px and tablet layouts. Automated checks reported no violations in the 68 sampled desktop and touch views across light and dark mode. Eleven priority views also fit at 200% browser zoom. The 15 admin unit tests, 15 affected backend tests and 503 design system tests passed. Admin and backend lint retained their existing warning counts of four and 28 respectively.

## Release checks

- Deploy the admin API credential validation with or before the updated admin form. No database migration or change to the administrator role is required.
- Before wider release, check the search dialog, access review and session recovery with a screen reader and physical phone keyboard. Use staff trials to evaluate the five-second triage and ten-second lookup goals from [the experience plan](admin-experience-plan.md). Browser automation cannot establish those timings.
- Existing operational limits remain in effect. CSV export stops at 5,000 rows. Administrator creation still grants full access and marks the email verified. The review screen does not establish email ownership.
