# Design rules

New web work goes into the redesigned dashboard ("v2", `apps/web/components/next`). The code wins.

## Principles

- Trust is the product: when unsure, choose the more transparent, more reversible option.
- Clarity over decoration: plain labels, visible state, nothing that needs explaining.
- One primary action per view; everything else is secondary or a text link.
- One way to do each thing: reuse `apps/web/components/next/ui`; fix a pattern, do not fork it.
- Design for a 360px-wide phone first, then widen.
- Show the work: every wait, success and failure is visible on screen.

## Tokens (v2)

| Group | Values (`apps/web/components/next/next.css:6`; dark mode at `:46`) |
|---|---|
| Brand | `--nx-primary` `#00492f` (forest), `-hover` `#003a23`, `--nx-on-primary` `#ffffff` |
| Surface | `--nx-bg` `#f8faf8`, `--nx-surface` `#ffffff`, `--nx-surface-2` `#f1f8f1` |
| Line | `--nx-border` `#dfe2de`, `--nx-border-strong` `#c4c8c2`, `--nx-divider` `#e7eae6` |
| Text | `--nx-text` `#1d211c`, `--nx-text-2` `#474c46`, `--nx-muted` `#60655f`, `--nx-disabled` `#8b918a` |
| Green | `--nx-tint` `#e9f6e9`, `-border` `#c9e8ca`, `-text` `#0b2a1b`, `--nx-accent-text` `#00492f` |
| Cream, gray | `--nx-cream` `#faf1e5`, `-border` `#ecdcc5`, `-text` `#3d3222`; `--nx-gray-pill` `#eff1ef` |
| Amber | `--nx-amber` `#fff1c9`, `-border` `#ecd58a`, `-text` `#5c3900` |
| Red | `--nx-red` `#fde8e6`, `-border` `#f5c6c1`, `-text` `#9b1c14`, `--nx-danger` `#b3261e` |
| Radius | `--nx-radius-card` 16px, `--nx-radius-control` 12px, pills 999px, dialogs 24px |
| Shadow | `--nx-shadow` `0 1px 2px rgba(0,0,0,.06)`, `--nx-shadow-pop` `0 8px 24px rgba(0,0,0,.12)` |
| Spacing | 4, 8, 12, 16, 20, 24 (`nx-gap-1` to `nx-gap-6`); 2, 6, 10 inside controls; card padding 20 |
| Type | Geist, body 16/1.5; h1 34 (28 on phones), h2 18, h3 16, lead 17, controls 15, labels 14, small 13 |
| Weight | 600 headings, buttons, labels; 500 nav, tabs, menu items; 700 count badges; 400 body |
| Breakpoints | `max-width` 860 (tab bar), 640 (phone layout, sheets), 520 (narrow phone) |
| Z-index | 1–5 local, 19 booking bar, 20 header and tab bar, 200/201 dialog, 210 menu, 220 select list |
| Controls | input 48, button 48 (`sm` 40), chip 44, icon button 44×44, switch 52×32 |

- Use a token or an `nx-` class; add a token to `next.css` before adding a new literal.
- Put responsive layout in CSS media queries, never in a viewport hook (`no-js-responsive-hook`).
- Classic uses `packages/ui/src/tokens.ts` and Radix Themes props (no Tailwind). Do not restyle it.

## Native tokens

- Source: `packages/ui-native/src/theme`. Build screens from `@welpco/ui-native`; no hex in screens.
- Roles `primary`, `neutral`, `info`, `success`, `warning`, `danger`, each a 12-step Radix scale.
- Light primary is forest `#004b2d` (pressed `#003a23`), background `#fbf8f2`, cream `#fbf0e3`.
- `SPACE` 4, 8, 12, 16, 24, 32, 40, 48, 64; `PAGE_GUTTER` 20; `RADIUS` 6, 14, 18, 24, 9999.
- `TEXT_SIZE` 12, 14, 16 (body), 18, 20, 24, 32, 48, 60 in Geist; `DURATION` 120, 200, 320 ms.
- `MIN_TOUCH_TARGET` 44; buttons are 52 or 40 high, fields 48 or 40.

## Colour

- Green: confirmed or positive. Amber: waiting or needs attention. Red: a problem or destructive.
- Gray: finished or inactive. Cream: notes. Native and classic add `info` (blue); v2 has no blue.
- Map booking statuses in `apps/web/components/next/lib/booking-status.ts`, not per screen.
- No raw hex or colour names in components: `var(--nx-*)` in v2, `SEMANTIC_COLOR.*` in classic.
- Text contrast at least 4.5:1; large text, icons and borders 3:1. Never signal by colour alone.

## Inline styles

- `no-disallowed-inline-style` checks every JSX `style={{ … }}` literal.
- Always allowed: `width`, `height` and their `min`/`max` forms, `flex*`, `display`, `objectFit`.
- `var(--…)`, keyword, zero or computed values only: position, `zIndex`, colours, borders, margin.
- Forbidden: other properties (`gap`, `fontSize`, `background`, …) and hex or pixel literals.
- In v2, move the style to an `nx-` class in the screen's CSS file.
- Exception: the marketing site (`apps/web/components/features/marketing`) is inline on purpose.

## Forms

- Put the label above the field with `Field` (`apps/web/components/next/ui/index.tsx:671`).
- Pass `Field`'s `id`, `describedBy` and `invalid` to the control (`aria-describedby`, `aria-invalid`).
- Show the error under the field with `role="alert"` and say what to fix; form errors in a `Callout`.
- Validate on blur and on submit, never on each keystroke.
- Set the right `type`, `inputMode` and `autoComplete`; use `inputMode`, not `type="number"`.
- Label buttons with the action verb ("Save address"); while submitting, set `loading` on that `Btn`.
- In `packages/*/src/platform` use `<Text as="label">` (`no-native-label-in-platform`).

## Feedback

- Empty: `EmptyState` with a plain title, one sentence and one action when there is a next step.
- Loading: `Skeleton` or `ListSkeleton` shaped like the result; spinners only inside buttons.
- Error: `ErrorState` (red callout, `role="alert"`) with a "Try again" action; never a dead end.
- Callouts: cream note, green success, amber warning, red error. v2 has no toasts: confirm inline.
- Confirm destructive actions with `ConfirmDialog` (`apps/web/components/next/ui/dialog.tsx:134`).
- Title asks ("Cancel booking?"), text gives the cost, buttons use verbs ("Keep booking").

## Navigation

- Shell (`apps/web/components/next/shell`, `next.css:112`): sticky 64px header on every v2 page.
- At 860px and below the links move to a fixed bottom tab bar: five items at most, 52px targets.
- Header, footer and pages align to a 1200px content width, with 24px gutters (16px on phones).
- Add sections in `shell/nav.ts`; mark the current one `aria-current="page"`.
- Deep pages start with `BackLink`; v2 has no breadcrumbs. Dialogs become sheets at 640px and below.

## Trust and money

- Show the price before commitment and name it: "Estimated total", "Before tax", "From …".
- Format money with `Intl.NumberFormat` (`en-CA`/`fr-CA`, CAD); show fees and tax before confirming.
- Say when money moves: a card check "is not a charge"; state when the charge happens.
- Commit money with an explicit button showing amount and card; no toggles, no countdowns.
- Show ratings to one decimal with the review count; with no reviews, say so.
- Show verification as a green `Badge` beside the name; keep "Report a problem" on booking pages.

## Accessibility

- WCAG 2.1 AA is the floor. Touch targets are at least 44×44px.
- Every action works by keyboard, in visual order; `Escape` closes overlays.
- Keep the focus ring: 2px solid `--nx-accent-text`, 2px offset (`next.css:95`).
- Keep the landmarks: skip link, `<header>`, labelled `<nav>`, one `<main>`, `<footer>`.
- Icon-only buttons need an accessible name (`require-iconbutton-aria-label`); no clickable `<div>`.
- Honour reduced motion; check each new screen by keyboard, at 200% zoom and in dark mode.

## Motion

- Motion shows cause and effect only: 120ms for hovers and menus, 160–220ms for dialogs and sheets.
- Use `ease` or `ease-out` (dialogs: `cubic-bezier(0.2, 0.8, 0.2, 1)`) on opacity, transform, colour.
- Respect `prefers-reduced-motion: reduce` in every animation (`next.css:1095`); only loaders loop.

## Voice

- Warm, direct, competent: plain words, second person, active voice, sentence case.
- Say "Sign in" and "Sign out", never "Log in", "Login" or "Logout" (`canonical-signin-signout`).
- Say "Welper", "booking", "Try again", "We couldn't …"; not "provider", "appointment", "Retry".
- Errors say what happened and what to do next. No guilt copy, fake urgency or pre-checked consent.

## Internationalisation

- Ship English and French together; no hard-coded strings, including `aria-label` and `alt`.
- v2 strings: `apps/web/messages/next/<screen>.{en,fr}.json`; shared: `apps/web/messages/{en,fr}.json`.
- Use ICU plurals and placeholders; format dates, numbers and money with `Intl` and the locale.
- Leave room for 30% longer text: no fixed widths on labelled controls.

## Icons

- v2 uses `lucide-react` only; `@radix-ui/react-icons` stays in classic.
- Sizes: 14–16 inline, 18 in menus and rows, 20 in icon buttons and the tab bar, 24–28 feature.
- Icons beside a label get `aria-hidden`. Native uses Ionicons through the kit's `Icon`.

## Enforcement

| Rule (`packages/eslint-plugin-design/src/rules`) | Flags |
|---|---|
| `no-disallowed-inline-style` | inline `style` properties or literal values outside the allow-list |
| `no-raw-semantic-color` | `color` red, green, blue or amber on `Button`, `Callout`, `Text`, `IconButton` |
| `no-js-responsive-hook` | `useIsMobile`-style hooks and width `window.matchMedia` in components |
| `require-iconbutton-aria-label` | `<IconButton>` without `aria-label` or `aria-labelledby` |
| `no-native-label-in-platform` | native `<label>` in files under `src/platform/` |
| `canonical-signin-signout` | "Log in", "Login", "Log out", "Logout" in visible copy |
| `require-token-size` | a Radix `size` outside the component's scale (fields 1–3, buttons 1–4) |

- All run at `warn` from the root `eslint.config.js`; mobile, backend and `ui-native` are skipped.
- `pnpm check:design-lint` (`scripts/check-design-lint.mjs`) fails when a file exceeds its baseline.
- Storybook (`apps/design-system`) covers the classic kit only; check v2 in the running app.
