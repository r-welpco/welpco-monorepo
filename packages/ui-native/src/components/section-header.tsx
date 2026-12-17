import { Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { MIN_TOUCH_TARGET, SPACE } from "../theme/tokens";
import { Heading, Text } from "./text";

export interface SectionHeaderProps {
  title: string;
  /** Optional link on the right, e.g. "See all". */
  actionLabel?: string;
  /** Muted note on the right when there is no action, e.g. "3 jobs". */
  detail?: string;
  onAction?: () => void;
  accessibilityHint?: string;
  /** "4" (18pt, default) between page sections; "5" for a screen's lead section. */
  size?: "4" | "5";
  style?: StyleProp<ViewStyle>;
}

/** Section title with an optional trailing text action. */
export function SectionHeader({
  title,
  actionLabel,
  detail,
  onAction,
  accessibilityHint,
  size = "4",
  style,
}: SectionHeaderProps) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 310;
  return (
    <View style={[styles.row, stacked && styles.stacked, style]}>
      <Heading size={size} color="primary" style={stacked ? undefined : styles.title}>
        {title}
      </Heading>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          accessibilityHint={accessibilityHint}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={({ pressed }) => [styles.action, { opacity: pressed ? 0.55 : 1 }]}
        >
          <Text size="2" weight="medium" color="primary">
            {actionLabel}
          </Text>
        </Pressable>
      ) : detail ? (
        <Text size="2" color="muted">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: SPACE["3"], rowGap: SPACE["1"] },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  action: {
    maxWidth: "100%",
    minHeight: MIN_TOUCH_TARGET - 16,
    justifyContent: "center",
  },
});
