import { Text as RNText, type TextProps as RNTextProps } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, TEXT_SIZE, type TextSize, type TextWeight } from "../theme/tokens";

export type TextColor = "default" | "muted" | SemanticRole;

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
  const resolvedColor =
    color === "default"
      ? colors.text
      : color === "muted"
        ? colors.textMuted
        : colors.roles[color][11];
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
export function Heading({ size = "6", weight = "bold", color, ...rest }: HeadingProps) {
  const { scheme } = useTheme();
  // Page titles carry the brand green in light mode; smaller headings stay neutral.
  const pageTitle = size === "7" || size === "8" || size === "9";
  const resolved = color ?? (pageTitle && scheme === "light" ? "primary" : "default");
  return <Text accessibilityRole="header" size={size} weight={weight} color={resolved} {...rest} />;
}
