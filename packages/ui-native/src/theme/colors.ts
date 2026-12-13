import {
  amber,
  amberDark,
  blue,
  blueDark,
  grass,
  grassDark,
  green,
  greenDark,
  olive,
  oliveDark,
  red,
  redDark,
} from "@radix-ui/colors";

/**
 * Same Radix scales the web theme renders: step 1 = app
 * background … 9 = solid accent … 12 = highest-contrast text.
 */
export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type Scale = Record<Step, string>;

/** Semantic roles. Product code picks a role, never a hue. */
export type SemanticRole = "primary" | "neutral" | "info" | "success" | "warning" | "danger";

export type ColorScheme = "light" | "dark";

function toScale(radix: Record<string, string>): Scale {
  const steps = Object.values(radix);
  if (steps.length !== 12) throw new Error("Expected a 12-step Radix scale");
  return Object.fromEntries(steps.map((value, i) => [i + 1, value])) as Scale;
}

/**
 * Welpco brand colours, taken from the logo files: the forest green of the
 * mark and the cream of its light variant.
 */
export const BRAND = { forest: "#004b2d", forestDeep: "#003a23", cream: "#fbf0e3" } as const;

/**
 * Light-mode primary: grass tints for steps 1–8 (fills, borders), then the
 * logo's forest green for the solid, pressed and text steps. White text on
 * step 9 and step-11 text on the tints both pass 4.5:1.
 */
const BRAND_LIGHT: Record<string, string> = {
  brand1: grass.grass1,
  brand2: grass.grass2,
  brand3: grass.grass3,
  brand4: grass.grass4,
  brand5: grass.grass5,
  brand6: grass.grass6,
  brand7: grass.grass7,
  brand8: grass.grass8,
  brand9: BRAND.forest,
  brand10: BRAND.forestDeep,
  brand11: BRAND.forest,
  brand12: "#0b2a1b",
};

/**
 * - primary → the brand scale in light mode; grass in dark mode, where the
 *   forest green would disappear into the background.
 * - neutral → olive: the gray Radix Themes pairs with grass (`grayColor="auto"`),
 *   so surfaces and text match what the web app actually renders.
 */
const RADIX: Record<ColorScheme, Record<SemanticRole, Record<string, string>>> = {
  light: { primary: BRAND_LIGHT, neutral: olive, info: blue, success: green, warning: amber, danger: red },
  dark: {
    primary: grassDark,
    neutral: oliveDark,
    info: blueDark,
    success: greenDark,
    warning: amberDark,
    danger: redDark,
  },
};

/** Text color on a step-9 solid fill. The dark theme overrides primary for its brighter green. */
const CONTRAST: Record<SemanticRole, string> = {
  primary: "#ffffff",
  neutral: "#ffffff",
  info: "#ffffff",
  success: "#ffffff",
  warning: "#21201c",
  danger: "#ffffff",
};

export interface ThemeColors {
  /** Page background (neutral step 1). */
  background: string;
  /** Raised surfaces: cards, fields, sheets. */
  surface: string;
  /** Warm highlight surface (brand cream) for the occasional featured block, and the text to put on it. */
  accentSurface: string;
  onAccentSurface: string;
  /** Solid brand block (forest green) for a screen's one featured card, with its text colours. */
  brandSurface: string;
  onBrandSurface: string;
  onBrandSurfaceMuted: string;
  text: string;
  textMuted: string;
  /** Default 1px border (step 6) and emphasised border (step 7). */
  border: string;
  borderStrong: string;
  roles: Record<SemanticRole, Scale>;
  contrast: Record<SemanticRole, string>;
}

export function buildColors(scheme: ColorScheme): ThemeColors {
  const roles = Object.fromEntries(
    Object.entries(RADIX[scheme]).map(([role, radix]) => [role, toScale(radix)]),
  ) as Record<SemanticRole, Scale>;
  const neutral = roles.neutral;
  const light = scheme === "light";
  return {
    // A warm off-white ground so white cards and the cream accent both read.
    background: light ? "#fbf8f2" : neutral[1],
    surface: light ? "#ffffff" : neutral[2],
    accentSurface: light ? BRAND.cream : neutral[3],
    onAccentSurface: light ? BRAND.forest : neutral[12],
    brandSurface: light ? BRAND.forest : roles.primary[4],
    onBrandSurface: light ? "#ffffff" : neutral[12],
    onBrandSurfaceMuted: light ? "#c9e8ca" : roles.primary[11],
    text: neutral[12],
    textMuted: neutral[11],
    border: light ? "#e2dfd6" : neutral[6],
    borderStrong: neutral[7],
    roles,
    contrast: light ? CONTRAST : { ...CONTRAST, primary: neutral[1] },
  };
}
