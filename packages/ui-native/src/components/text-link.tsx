import { Text as RNText, type GestureResponderEvent } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY } from "../theme/tokens";

export interface TextLinkProps {
  children: string;
  onPress: (event: GestureResponderEvent) => void;
  /** "medium" (default) for standalone links; "inherit" inside running text. */
  weight?: "medium" | "inherit";
  accessibilityHint?: string;
}

/**
 * Inline link. Renders a nested Text so it can sit inside a sentence (e.g. a
 * checkbox label); used standalone, wrap it in `<Text>` for size and spacing.
 */
export function TextLink({ children, onPress, weight = "medium", accessibilityHint }: TextLinkProps) {
  const { colors } = useTheme();
  return (
    <RNText
      onPress={onPress}
      accessibilityRole="link"
      accessibilityHint={accessibilityHint}
      suppressHighlighting={false}
      style={[
        { color: colors.roles.primary[11], textDecorationLine: "underline" },
        weight === "medium" ? { fontFamily: FONT_FAMILY.medium } : null,
      ]}
    >
      {children}
    </RNText>
  );
}
