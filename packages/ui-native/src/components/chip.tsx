import type { ReactNode } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, PAGE_GUTTER, RADIUS, SPACE } from "../theme/tokens";
import { Icon, type IconName } from "./icon";
import { haptic, usePressScale } from "./internal";
import { Text } from "./text";

export interface ChipProps {
  label: string;
  /** Filter/choice state. Omit for a plain action chip. */
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  /** Optional trailing count, e.g. results per category. */
  count?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

const HEIGHT = 36;

/**
 * Pill for filters and quick choices. Selected chips gain a checkmark as well
 * as color (bible §5.5) and tick with a selection haptic.
 */
export function Chip({
  label,
  selected,
  onPress,
  icon,
  count,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
}: ChipProps) {
  const { colors } = useTheme();
  const press = usePressScale(0.95);
  const primary = colors.roles.primary;
  const isToggle = selected !== undefined;
  const on = !!selected;
  const fg = on ? primary[12] : colors.text;
  const leadingIcon: IconName | undefined = on ? "checkmark" : icon;

  return (
    <Pressable
      onPress={() => {
        if (isToggle) haptic.selection();
        onPress?.();
      }}
      onPressIn={press.handlers.onPressIn}
      onPressOut={press.handlers.onPressOut}
      disabled={disabled}
      hitSlop={(MIN_TOUCH_TARGET - HEIGHT) / 2}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (count != null ? `${label}, ${count}` : label)}
      accessibilityHint={accessibilityHint}
      accessibilityState={isToggle ? { selected: on, disabled } : { disabled }}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.chip,
            {
              backgroundColor: on ? primary[4] : pressed ? colors.roles.neutral[3] : colors.surface,
              borderColor: on ? primary[8] : colors.borderStrong,
              opacity: disabled ? 0.45 : 1,
            },
            press.style,
          ]}
        >
          {leadingIcon ? <Icon name={leadingIcon} size={16} color={on ? primary[11] : colors.textMuted} /> : null}
          <Text size="2" weight="medium" numberOfLines={1} style={{ color: fg }}>
            {label}
          </Text>
          {count != null ? (
            <Text size="2" style={{ color: on ? primary[11] : colors.textMuted }}>
              {String(count)}
            </Text>
          ) : null}
        </Animated.View>
      )}
    </Pressable>
  );
}

export interface ChipRowProps {
  children: ReactNode;
  /**
   * Extends the row to the screen edges so chips scroll under the gutter
   * (default true, for rows inside `Screen`).
   */
  bleed?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Horizontally scrolling row of chips (bible §9.6). */
export function ChipRow({ children, bleed = true, accessibilityLabel, style }: ChipRowProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={accessibilityLabel}
      style={[bleed ? styles.bleed : null, styles.row, style]}
      contentContainerStyle={[styles.content, bleed ? styles.bleedContent : null]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["1"] + 2,
    minHeight: HEIGHT,
    paddingHorizontal: SPACE["3"] + 2,
    paddingVertical: SPACE["1"],
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  row: { flexGrow: 0 },
  // Vertical padding keeps hit slop and press scale from clipping.
  content: { gap: SPACE["2"], paddingVertical: SPACE["1"], alignItems: "center" },
  bleed: { marginHorizontal: -PAGE_GUTTER },
  bleedContent: { paddingHorizontal: PAGE_GUTTER },
});
