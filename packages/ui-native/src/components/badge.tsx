import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";

export type BadgeTone = Extract<SemanticRole, "neutral" | "info" | "success" | "warning" | "danger">;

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
  const scale = colors.roles[tone];
  const compact = size === "1";
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={children}
      style={[
        styles.badge,
        {
          backgroundColor: scale[3],
          borderColor: scale[6],
          paddingHorizontal: compact ? SPACE["1"] + 2 : SPACE["2"],
          paddingVertical: compact ? 1 : 2,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={compact ? 12 : 14} color={scale[11]} /> : null}
      <Text size={size} weight="medium" numberOfLines={1} style={{ color: scale[12] }}>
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
    borderRadius: RADIUS.small,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
