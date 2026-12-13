/**
 * Native token values for the scales in documentation/design.md.
 * Names match the web tokens so the same vocabulary works on both platforms.
 */

/** 4pt grid. */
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

/** Form rhythm. */
export const FORM_SPACING = {
  labelGap: SPACE["1"],
  fieldGap: SPACE["3"],
  helperGap: SPACE["2"],
  submitGap: SPACE["4"],
  sectionGap: SPACE["6"],
  titleGap: SPACE["2"],
} as const;

/** Page gutter on phones. */
export const PAGE_GUTTER = 20;
export const CARD_PADDING = 20;
export const CARD_SHADOW = "0 1px 2px rgba(18, 52, 36, 0.04), 0 5px 18px rgba(18, 52, 36, 0.04)";

/** Corner radii. */
export const RADIUS = {
  none: 0,
  small: 6,
  medium: 12,
  large: 18,
  xlarge: 24,
  full: 9999,
} as const;

/** Size → font size + line height. */
export const TEXT_SIZE = {
  "1": { fontSize: 13, lineHeight: 18 },
  "2": { fontSize: 14, lineHeight: 21 },
  "3": { fontSize: 16, lineHeight: 24 },
  "4": { fontSize: 18, lineHeight: 24 },
  "5": { fontSize: 20, lineHeight: 26 },
  "6": { fontSize: 24, lineHeight: 29 },
  "7": { fontSize: 28, lineHeight: 34 },
  "8": { fontSize: 48, lineHeight: 50 },
  "9": { fontSize: 60, lineHeight: 60 },
} as const;
export type TextSize = keyof typeof TEXT_SIZE;

/**
 * Weights. Custom fonts need one family per weight on native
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

/** Minimum hit area. */
export const MIN_TOUCH_TARGET = 44;

/** Durations (ms). */
export const DURATION = {
  fast: 120,
  standard: 200,
  slow: 320,
} as const;
