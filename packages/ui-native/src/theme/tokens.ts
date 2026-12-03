/**
 * Native token values for the scales in packages/ui/ui-ux-bible.md.
 * Names match the web tokens so the same vocabulary works on both platforms.
 */

/** §7.1 — 4pt grid. */
export const SPACE = {
  "1": 4,
  "2": 8,
  "3": 12,
  "4": 16,
  "5": 24,
  "6": 32,
  "7": 40,
  "8": 48,
  "9": 64,
} as const;
export type SpaceToken = keyof typeof SPACE;

/** §7.2 — form rhythm. */
export const FORM_SPACING = {
  labelGap: SPACE["1"],
  fieldGap: SPACE["3"],
  helperGap: SPACE["2"],
  submitGap: SPACE["4"],
  sectionGap: SPACE["6"],
  titleGap: SPACE["2"],
} as const;

/** §8.2 — page gutter on phones. */
export const PAGE_GUTTER = 20;

/** §12.1 */
export const RADIUS = {
  none: 0,
  small: 6,
  medium: 14,
  large: 18,
  xlarge: 24,
  full: 9999,
} as const;

/** §6.2 — size → font size + line height. */
export const TEXT_SIZE = {
  "1": { fontSize: 12, lineHeight: 18 },
  "2": { fontSize: 14, lineHeight: 21 },
  "3": { fontSize: 16, lineHeight: 24 },
  "4": { fontSize: 18, lineHeight: 24 },
  "5": { fontSize: 20, lineHeight: 26 },
  "6": { fontSize: 24, lineHeight: 29 },
  "7": { fontSize: 32, lineHeight: 35 },
  "8": { fontSize: 48, lineHeight: 50 },
  "9": { fontSize: 60, lineHeight: 60 },
} as const;
export type TextSize = keyof typeof TEXT_SIZE;

/**
 * §6.3 — weights. Custom fonts need one family per weight on native
 * (Android ignores fontWeight for custom families), so weights map to the
 * Geist faces the app loads with `useWelpcoFonts()`.
 */
export const FONT_FAMILY = {
  light: "Geist_300Light",
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
} as const;
export type TextWeight = keyof typeof FONT_FAMILY;

/** §9.5 — minimum hit area. */
export const MIN_TOUCH_TARGET = 44;

/** §10.1 — durations (ms). */
export const DURATION = {
  fast: 120,
  standard: 200,
  slow: 320,
} as const;
