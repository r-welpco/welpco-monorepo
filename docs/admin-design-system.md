# Admin design system · Phase 11

The admin uses the existing Welpco UI kit and Radix theme. Helpers in the admin app cover patterns specific to staff workflows. The design system lives alongside the components so the production pages and tests use the same implementation.

## Which layer owns each decision?

| Concern | Source | Examples |
| --- | --- | --- |
| Theme and measurements | [Admin theme](../apps/admin/app/admin-theme.css) | Text, surface and action colors, control height, panel padding, radii, spacing, keyboard focus and dark overrides |
| Native fields | [Global form styles](../apps/admin/app/globals.css) | Inputs, selects and textareas in the main workspace, authentication forms and Radix portals |
| Repeated patterns | [CSS primitives](../apps/admin/components/primitives.module.css) | Panels, primary and supporting actions, selected views |
| Page structure | [Workspace](../apps/admin/app/workspace.css) and [page header](../apps/admin/components/admin-page-header.tsx) | Navigation, heading and action placement, mobile toolbar |
| Empty, invalid and failed results | [ResultState](../apps/admin/components/result-state.tsx) and [LoadFailure](../apps/admin/components/collection.tsx) | Empty queues, no matches, retry, expired sign-in and access denied |
| Dates and status text | [Formatters](../apps/admin/lib/admin-format.ts) and [AdminDateTime](../apps/admin/components/admin-date-time.tsx) | Service dates, operator-local timestamps and explicitly zoned records |
| Domain statuses | Welpco UI Badge and [TicketStatus](../apps/admin/app/(dashboard)/support-tickets/ticket-status.tsx) | Account, booking, ticket, moderation, promo and payout states |

## Applying the patterns

**Choose the action by consequence.** Use a primary button for the main submission or transition. Use an outline for a secondary command such as Refresh, soft for navigation out of a state, quiet for cancellation, and danger for destructive actions. Keep the element semantic. Use a link for navigation and a button for a command.

**Keep selection distinct from submission.** Jobs, Support, Portfolio, Audit log and the desktop record lists use the same selected view treatment. Set `aria-current="page"` on the active URL or `aria-pressed` on a toggle. The shared style reads these attributes. Each queue owns its own wrapping, grid or compact select layout.

**Compose layout locally.** Use a primitive directly or compose it into the relevant CSS module. For example, a queue can add its own padding without redefining surface colors or shadows.

```css
.inbox {
  composes: surface from "../../../components/primitives.module.css";
  padding: var(--panel-padding);
}
```

The control minimum is 42px on desktop and 44px at phone widths. Compact table utilities and icon controls have their own sizing. Favor the shared control height for new form and queue actions. Keep focus outlines visible and honor the reduced motion preference.

**Show the right result.** Use the embedded state inside an existing panel and the standalone state for an entire collection. When filters exclude all records, offer a path back to the complete list. Avoid a reset link to the exact same empty view. Keep request errors separate and preserve their retry, sign-in or return actions.

**Preserve meaning across screens.** A scheduled service day stays on the same calendar date in the booking, job and account history. Use the timestamp component for events that represent instants. Keep explicit Toronto timezone requirements for audit and financial records. A badge always carries a text label alongside its color.

## Regression checks

The [maintained workspace tests](../apps/admin/e2e/maintained.spec.ts) compare the selected view on four queues, check mobile touch heights and verify recovery from an empty filtered audit log. The [record tests](../apps/admin/e2e/records.spec.ts) cover focus restoration and overflow inside previews.

Phase 11 verification used a local production build with the hosted preview API. Browser reads passed through the local test harness. The walkthrough covered all twelve maintained destinations in Chromium at 1366px and 390px in light mode and 768px and 360px in dark mode. It also covered record details and dialogs. Phone widths used touch emulation. Populated edge cases and writes ran against local fixtures. No business data, permissions or API contracts changed.

The shared [HoverCard story](../apps/design-system/stories/Components/hover-card.stories.tsx) also labels the avatar that opens the card and gives the repeated portrait beside the name an empty alt attribute. This fixes the missing alternative text reported by the Storybook accessibility check without changing the shared runtime component.
