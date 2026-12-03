import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";

/** Status roles, plus "primary" (brand tint), "accent" (cream) and "onBrand" for a brand `Card`. */
export type BadgeTone =
  | Extract<SemanticRole, "primary" | "neutral" | "info" | "success" | "warning" | "danger">
  | "accent"
  | "onBrand";

export interface BadgeProps {
  children: string;
  /**
   * Status families (bible §20.4): warning = attention (pending), info = active
   * (in progress), success = positive (accepted), danger = destructive
   * (cancelled), neutral = closed/completed.
   */
  tone?: BadgeTone;
  icon?: IconName;
  /** "1" = compact (12pt text) for dense rows; "2" (default) = 14pt. */
  size?: "1" | "2";
  style?: StyleProp<ViewStyle>;
}

/**
 * Passive status label: always soft with high-contrast text (step 12), never
 * solid — solid reads as a call to action (§20.4).
 */
export function Badge({ children, tone = "neutral", icon, size = "2", style }: BadgeProps) {
  const { colors } = useTheme();
  const special =
    tone === "onBrand"
      ? { bg: "rgba(255, 255, 255, 0.16)", fg: colors.onBrandSurface }
      : tone === "accent"
        ? { bg: colors.accentSurface, fg: colors.onAccentSurface }
        : null;
  const scale = colors.roles[special ? "neutral" : (tone as SemanticRole)];
  const bg = special?.bg ?? scale[3];
  const fg = special?.fg ?? scale[12];
  const compact = size === "1";
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={children}
      style={[
        styles.badge,
        {
          backgroundColor: bg,
          paddingHorizontal: compact ? SPACE["2"] : SPACE["2"] + 2,
          paddingVertical: compact ? 2 : 3,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={compact ? 12 : 14} color={special ? fg : scale[11]} /> : null}
      <Text size={size} weight="medium" numberOfLines={1} style={{ color: fg }}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: SPACE["1"],
    borderRadius: RADIUS.full,
  },
});
