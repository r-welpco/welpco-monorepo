# Admin interaction review · Phase 10

December 16, 2026

## Walkthrough

The starting point was Phase 9 on the preview branch. A local production build read the deployed preview API after normal administrator sign-in. The browser test harness allowed those GET responses on the local origin without changing the deployed origin policy. Preview checks opened records, dialogs and forms without submitting business changes.

| Observed friction | Design response |
| --- | --- |
| A phone preview clipped identifiers and participant names even while the document and outer dialog fit. The row’s no-wrap rule also applied to its nested dialog. | Limit the rule to action controls. Wrap full identifiers on separate lines, keep the timezone with the schedule and leave the full-record link in the sheet footer. The [record tests](../apps/admin/e2e/records.spec.ts) now measure the scrollable article itself. |
| A short address card stretched to match a long payment table. Operators had to scroll past participants and scheduling to reach payment details. | Put payment beside schedule, participants and notes on desktop. Keep one column on phones. Tighter tables and timelines keep the dates, statuses and IDs visible. |
| When switching between records, history and related links looked similar to other actions. | Distinguish the path back to previous records, mark pending links, and show navigation progress and loading placeholders. Respect reduced motion. |
| Case links competed with the jump to a decision. The parties’ statements blended together. | Keep captured funds and the decision link in a single sticky strip. Give supporting links less emphasis and distinguish the response from the original statement. |
| Editing an account visually dominated the user summary. Form controls in portal dialogs looked unrelated to the workspace. | Give identity more prominence, anchor account editing and previews to the bottom on phones, and align labels, validation, control sizes and confirmation areas. |
| Payout totals looked similar to secondary counts. | Emphasize the amount and align counts below wrapped labels. Keep warning colors for exclusions. |

## Measured on the same preview records

| Page height at default zoom | Phase 9 | Phase 10 |
| --- | ---: | ---: |
| Booking, 1366px wide | 2,594px | 2,220px |
| Booking, 390px wide | 3,735px | 3,522px |
| Dispute, 1366px wide | 1,063px | 1,006px |
| Dispute, 390px wide | 1,602px | 1,535px |

The numbers describe the sampled records. Different histories, service answers and evidence change page length.

## Verification scope

- Chromium in light mode at 1366 × 850 and 390 × 844, with dark checks at 768 × 900 and 360 × 800. Phone checks used touch emulation.
- The walkthrough covered account details and management, booking previews, booking details and payment, dispute review, payouts and the promo editor. Secondary checks included Today, lists, support, reports, reviews and a job detail.
- Checked document and dialog widths and ran automated axe checks for WCAG 2.0 and 2.1 A and AA. Manual screen reader and physical device testing remain outside this review.
- The [fixture suite](../apps/admin/e2e) exercises connected navigation, drafts, confirmation and write flows. No deployment settings, API contracts, permissions, data model or payment rules changed.
