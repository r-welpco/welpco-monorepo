# @welpco/ui-native

> Last verified: 2026-11-06 · generated from implementation

React Native component kit for `apps/mobile`, the native counterpart of `@welpco/ui`. The rules live in `packages/ui/ui-ux-bible.md`; §26 covers what differs on native.

| | |
|---|---|
| Package name | `@welpco/ui-native` |
| Location | `packages/ui-native/` |
| Entry point | `./src/index.ts` (consumed as TS source; Metro compiles it) |
| Dependencies | `@radix-ui/colors`. Peers: `react`, `react-native`, `react-native-safe-area-context`, `@react-native-community/datetimepicker` (dev-installed at the mobile app's versions for `type-check`). |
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

### Forms and wizard

All fields share `FieldShell` (label above, required `*`, helper or error, optional right-aligned `aside`) and `useFieldBorder` (2px focus/error ring). Every string is passed in by the caller, so screens supply translations.

| Component | Notes |
|---|---|
| `PasswordField` | Show/hide toggle (`showLabel`/`hideLabel`) and an optional 4-segment `strength` meter (`scorePassword()` from `@welpco/validation`); the meter hides while there is an error. |
| `TextArea` | Multiline field with a `counter` shown beside the helper or error. |
| `CodeInput` | 6 digit cells over one transparent `TextInput`, so paste, iOS one-time-code suggestions and Android autofill work. `onComplete` fires once all digits are in. |
| `PhoneField` | Country button (flag + dial code) opening a `Sheet` list, plus a national-number input. Takes `countries` (`{ code, dialCode, label }`); convert with `toE164()`. |
| `DateField` | Shows the date formatted for `locale`. iOS opens a spinner in a `Sheet`, Android the system dialog. Value is `YYYY-MM-DD`; dates are handled at local noon so time zones never shift the day. |
| `Checkbox` | 44pt row; `label` can contain `TextLink`s, with a plain `accessibilityLabel` for screen readers. |
| `ChoiceGroup` / `ChoiceCard` | Radio group of tiles; selected tile gets the 2px border, tinted background and a filled radio dot. |
| `StepHeader` | Back button, "Step X of Y" and a segmented progress bar (announced as a progress bar). |
| `TextLink` | Underlined primary link, nestable inside `Text`. |
| `Sheet` | Modal sheet: native page sheet on iOS (swipe to dismiss), full screen on Android. One at a time. |

`apps/mobile/src/app/dev/kit.tsx` is a development-only gallery of these components (redirects home in release builds).
