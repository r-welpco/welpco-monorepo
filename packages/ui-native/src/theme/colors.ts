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
export const BRAND = { forest: "#00462f", forestDeep: "#003a23", cream: "#fbf1e2" } as const;

/**
 * Light-mode primary: grass tints for steps 1–8 (fills, borders), then the
 * logo's forest green for the solid, pressed and text steps. White text on
 * step 9 and step-11 text on the tints both pass 4.5:1.
 */
const BRAND_LIGHT: Record<string, string> = {
  brand1: grass.grass1,
  brand2: "#f1f8f1",
  brand3: "#e5f4eb",
  brand4: grass.grass4,
  brand5: grass.grass5,
  brand6: "#c4e5d3",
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
    primary: { ...grassDark, grass3: "#1c352b" },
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
    // Match V2 page and card surfaces while keeping the dark Radix scale.
    background: light ? "#faf9f5" : "#0e1714",
    surface: light ? "#ffffff" : "#17221e",
    accentSurface: light ? BRAND.cream : "#28251f",
    onAccentSurface: light ? BRAND.forest : neutral[12],
    brandSurface: light ? BRAND.forest : "#123f30",
    onBrandSurface: light ? "#ffffff" : neutral[12],
    onBrandSurfaceMuted: light ? "#c4e5d3" : "#b7dfca",
    text: light ? "#192a23" : "#edf3ee",
    textMuted: neutral[11],
    border: light ? "#e5e7df" : "#304039",
    borderStrong: neutral[7],
    roles,
    contrast: light ? CONTRAST : { ...CONTRAST, primary: neutral[1] },
  };
}
