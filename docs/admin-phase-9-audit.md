# Admin UI and UX audit · Phase 9

December 16, 2026

## What made the work harder

The highest cost was scanning. With just ten preview bookings, staff had to scroll past repeated labels, buttons and wrapped time zones to compare dates and payments. On Today, one dispute appeared both as an open case and as a booking on hold. Giving each queue the same visual weight made the follow-up look as urgent as the decision.

| Priority | Finding | Change |
| --- | --- | --- |
| High | On a phone, search, view selection, filters, sorting and export used almost half the first screen. Desktop rows repeated the same labels and had no column headings. | Align Users and Bookings under column headings. Keep the filter button next to search, pair the two selectors and group status with Preview and View on phones. Retain the export scope. |
| High | A large signup queue could distract from a single case requiring a decision. Marketplace tiles pushed the report links below the fold. | Keep urgent work first on phones. Give the first urgent action a filled button, show filing age next to its reason and quiet the secondary headings. On desktop, group metrics across the top and keep payout information separate from case work. |
| Medium | The first report appeared more than 500px down the phone screen. Report topics and payout sections resembled ordinary text. | Shorten the report header, give category links clear tap targets, and identify output formats on each report. Separate booking and welper counts on the payout preview. |
| Medium | Booking summaries repeated the same payment and authorization state. Dates and status values looked like raw database fields. The support link blended into the return path. | Format calendar dates without a timezone shift, retain the service timezone, and show a second authorization value only when different. Visually separate support from navigation back to the list. |
| Medium | The mobile review layout pushed the second participant and moderation control out of view. Empty queues looked like unfinished panels. | Pair reviewer and recipient, keep the comment prominent, and give empty views a recognizable symbol and clear next step. Preserve distinct error states. |
| Medium | Staff identity and lower destinations could slip below the viewport. | Keep the account and sign-out control visible, allow the navigation list to scroll independently, and retain a compact layout on short laptops. |

## Before and after

These measurements describe the same preview lists at default zoom. Operator speed was not measured.

| Measure | Before | Phase 9 |
| --- | ---: | ---: |
| Complete booking rows at 1366 × 850 | 5 | 7 |
| Complete booking rows at 390 × 844 | 2 | 3 |
| Top of first booking View action at 390px | 555px | 455px |
| Top of first report at 390px | 526px | 365px |
| Height of the first 25 users at 390px, including navigation | 5,737px | 4,474px |

## Verification and limits

- Compared sign-in, all twelve maintained destinations, global search and four record details on desktop and phone. Signed in through a local production build against the deployed preview API. A Playwright route allowed the browser to read preview GET responses from localhost. No deployment settings changed and no business records were edited.
- Used Chromium at 1366 × 850 and 390 × 844 in light mode. Rechecked key layouts at 1024px, 768px and 360px in dark mode. Phone checks used touch emulation. No page-level horizontal overflow appeared. Automated axe checks covered WCAG 2.0 and 2.1 A and AA rules. A clean scan cannot establish full accessibility.
- Used the [admin browser suite](../apps/admin/e2e) with fixtures for write flows, long queues, recovery and keyboard navigation. The preview snapshot included sparse or empty support, portfolio, promo and audit queues. Populated versions of those queues need another visual review as preview volume grows.
- The audit covers the maintained workspace. Legacy pages accessible only by direct URL, physical devices and assistive technology testing remain outside this pass.
