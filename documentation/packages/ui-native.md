# @welpco/ui-native

> Last verified: 2026-11-06 · generated from implementation

React Native component kit for `apps/mobile`, the native counterpart of `@welpco/ui`. The rules live in `packages/ui/ui-ux-bible.md`; §26 covers what differs on native.

| | |
|---|---|
| Package name | `@welpco/ui-native` |
| Location | `packages/ui-native/` |
| Entry point | `./src/index.ts` (consumed as TS source; Metro compiles it) |
| Dependencies | `@radix-ui/colors`. Peers: `react`, `react-native`, `react-native-safe-area-context` (dev-installed at the mobile app's versions for `type-check`). |
| Consumers | `apps/mobile` |

## Theme (`src/theme/`)

- `colors.ts`: semantic roles built from Radix light and dark scales. `primary` → grass, `neutral` → olive, `info` → blue, `success` → green, `warning` → amber, `danger` → red. Also `background`, `surface`, `text`, `textMuted`, `border`, `borderStrong`, and per-role `contrast` text for solid fills.
- `tokens.ts`: `SPACE` (4pt grid), `FORM_SPACING`, `PAGE_GUTTER`, `RADIUS`, `TEXT_SIZE`, `FONT_FAMILY` (Geist faces), `MIN_TOUCH_TARGET`, `DURATION`.
- `theme-provider.tsx`: `ThemeProvider` follows the device appearance (or a forced `scheme`). `useTheme()` returns `{ scheme, colors }`.

The app must load the Geist faces named in `FONT_FAMILY`. `apps/mobile/src/lib/fonts.ts` does this with `@expo-google-fonts/geist`, and the root layout waits for it.

## Components (`src/components/`)

| Component | Notes |
|---|---|
| `Text`, `Heading` | `size` 1–9 (default 3 / 16pt), `weight`, `color` (`default`, `muted`, or a semantic role). `Heading` sets `accessibilityRole="header"`. |
| `Button` | `variant` solid / soft / outline / ghost, `color` role, `size` 2 (40pt, with hit slop to 44pt) or 3 (48pt, default), `loading`. |
| `TextField` | `label` above the field, `required` (`*`), `helper`, `error` (live-region alert). 2px focus/error ring. `ref` type: `TextFieldRef`. |
| `Card` | Level-1 surface: 12pt radius, 1px border, subtle shadow in light mode. `size` 3 (16pt padding) or 4 (24pt). |
| `Callout` | `tone` info / success / warning / danger, with a glyph so color isn't the only signal. Warning and danger are announced as alerts. |
| `Screen` | Safe areas, theme background, 16pt gutters, keyboard avoidance, scroll by default, `centered` option. |
