import { StyleSheet, View, type ViewProps } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";

export interface CardProps extends ViewProps {
  /** "3" (16pt padding) for list rows — the default; "4" (24pt) for hero/summary cards. */
  size?: "3" | "4";
}

/** Elevation level 1 (bible §11): surface + 1px border, very subtle shadow in light mode. */
export function Card({ size = "3", style, ...rest }: CardProps) {
  const { colors, scheme } = useTheme();
  return (
    <View
      {...rest}
      style={[
        styles.card,
        {
          padding: size === "4" ? SPACE["5"] : SPACE["4"],
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        scheme === "light" ? styles.raised : null,
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.large,
    borderWidth: 1,
    gap: SPACE["3"],
  },
  raised: {
    boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06)",
  },
});
