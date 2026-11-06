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
 * Same Radix scales the web theme renders (ui-ux-bible §5): step 1 = app
 * background … 9 = solid accent … 12 = highest-contrast text.
 */
export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type Scale = Record<Step, string>;

/** Semantic roles (bible §5.1). Product code picks a role, never a hue. */
export type SemanticRole = "primary" | "neutral" | "info" | "success" | "warning" | "danger";

export type ColorScheme = "light" | "dark";

function toScale(radix: Record<string, string>): Scale {
  const steps = Object.values(radix);
  if (steps.length !== 12) throw new Error("Expected a 12-step Radix scale");
  return Object.fromEntries(steps.map((value, i) => [i + 1, value])) as Scale;
}

/**
 * - primary → grass: the brand accent (`SEMANTIC_COLOR.primary`).
 * - neutral → olive: the gray Radix Themes pairs with grass (`grayColor="auto"`),
 *   so surfaces and text match what the web app actually renders.
 */
const RADIX: Record<ColorScheme, Record<SemanticRole, Record<string, string>>> = {
  light: { primary: grass, neutral: olive, info: blue, success: green, warning: amber, danger: red },
  dark: {
    primary: grassDark,
    neutral: oliveDark,
    info: blueDark,
    success: greenDark,
    warning: amberDark,
    danger: redDark,
  },
};

/** Text color on a step-9 solid fill. Radix uses dark text on amber; white elsewhere. */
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
  return {
    background: neutral[1],
    surface: scheme === "light" ? "#ffffff" : neutral[2],
    text: neutral[12],
    textMuted: neutral[11],
    border: neutral[6],
    borderStrong: neutral[7],
    roles,
    contrast: CONTRAST,
  };
}
