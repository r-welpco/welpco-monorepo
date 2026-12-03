import { Text as RNText, type TextProps as RNTextProps } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { resolveForeground } from "./internal";
import { FONT_FAMILY, TEXT_SIZE, type TextSize, type TextWeight } from "../theme/tokens";

/** "onBrand" / "onBrandMuted" sit on a brand `Card`; "onAccent" on the cream surface. */
export type TextColor = "default" | "muted" | "onBrand" | "onBrandMuted" | "onAccent" | SemanticRole;

export interface TextProps extends RNTextProps {
  /** Bible §6.2 scale. Native body default is "3" (16pt) — see §26. */
  size?: TextSize;
  weight?: TextWeight;
  color?: TextColor;
  align?: "auto" | "left" | "center" | "right";
}

export function Text({
  size = "3",
  weight = "regular",
  color = "default",
  align,
  style,
  ...rest
}: TextProps) {
  const { colors } = useTheme();
  const resolvedColor = resolveForeground(colors, color);
  return (
    <RNText
      {...rest}
      style={[
        TEXT_SIZE[size],
        { fontFamily: FONT_FAMILY[weight], color: resolvedColor },
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}

export interface HeadingProps extends Omit<TextProps, "weight"> {
  weight?: TextWeight;
}

/** Bold, announced as a header. Pick `size` for hierarchy (bible §6.4). */
export function Heading({ size = "6", weight = "semibold", color, style, ...rest }: HeadingProps) {
  const { scheme } = useTheme();
  // Page titles carry the brand green in light mode; smaller headings stay neutral.
  const pageTitle = size === "7" || size === "8" || size === "9";
  const resolved = color ?? (pageTitle && scheme === "light" ? "primary" : "default");
  // Large titles tighten slightly, as in the brand type.
  const tight = TEXT_SIZE[size].fontSize >= 20 ? { letterSpacing: -TEXT_SIZE[size].fontSize * 0.02 } : null;
  return <Text accessibilityRole="header" size={size} weight={weight} color={resolved} style={[tight, style]} {...rest} />;
}
