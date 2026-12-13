import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { useFieldBorder } from "./field-shell";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";
import { FIELD_HEIGHT } from "./text-field";

export interface PickerTriggerProps {
  label: string;
  required?: boolean;
  /** Formatted value, or null to show the placeholder. */
  display: string | null;
  placeholder: string;
  /** Trailing glyph hinting at what opens (calendar, clock, chevron). */
  icon: IconName;
  /** Draws the focus ring while the picker is open. */
  open: boolean;
  error?: string | null;
  helper?: string;
  disabled?: boolean;
  onPress: () => void;
}

/** Kit-internal: the field-shaped button that opens Date/Time/Select pickers. */
export function PickerTrigger({
  label,
  required,
  display,
  placeholder,
  icon,
  open,
  error,
  helper,
  disabled,
  onPress,
}: PickerTriggerProps) {
  const { colors } = useTheme();
  const border = useFieldBorder(open, error);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}${required ? ", required" : ""}: ${display ?? placeholder}`}
      accessibilityHint={error ?? helper}
      accessibilityState={{ disabled: !!disabled, expanded: open }}
      style={({ pressed }) => [
        styles.box,
        {
          minHeight: FIELD_HEIGHT["3"],
          backgroundColor: pressed ? colors.roles.neutral[2] : colors.surface,
          opacity: disabled ? 0.5 : 1,
        },
        border,
      ]}
    >
      <View style={styles.value}>
        {/* Placeholder uses the same step as TextInput placeholders. */}
        <Text numberOfLines={2} style={display ? undefined : { color: colors.textMuted }}>
          {display ?? placeholder}
        </Text>
      </View>
      <Icon name={icon} size={18} color={open ? colors.roles.primary[11] : colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["2"],
    borderWidth: 1,
    borderRadius: RADIUS.medium,
    paddingHorizontal: SPACE["3"],
    paddingVertical: SPACE["2"],
  },
  value: { flex: 1 },
});
