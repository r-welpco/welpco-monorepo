import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FORM_SPACING, MIN_TOUCH_TARGET, RADIUS, SPACE } from "../theme/tokens";
import { Text } from "./text";

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Text, or Text containing `TextLink`s (e.g. "I accept the Terms"). */
  label: ReactNode;
  /** Plain-text label for screen readers when `label` contains links. */
  accessibilityLabel?: string;
  error?: string | null;
  disabled?: boolean;
}

/** Companion label sits beside the box, the one inline-label exception (bible §16.9). */
export function Checkbox({ checked, onChange, label, accessibilityLabel, error, disabled }: CheckboxProps) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const borderColor = error ? colors.roles.danger[8] : checked ? primary[9] : colors.borderStrong;

  return (
    <View>
      <Pressable
        onPress={() => onChange(!checked)}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled }}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={error ?? undefined}
        style={styles.row}
      >
        <View
          style={[
            styles.box,
            {
              borderColor,
              backgroundColor: checked ? primary[9] : colors.surface,
              opacity: disabled ? 0.5 : 1,
            },
          ]}
        >
          {checked ? (
            <Text size="2" weight="semibold" style={{ color: colors.contrast.primary }}>
              ✓
            </Text>
          ) : null}
        </View>
        <View style={styles.label}>
          {typeof label === "string" ? <Text size="2">{label}</Text> : label}
        </View>
      </Pressable>
      {error ? (
        <Text
          size="2"
          color="danger"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.error}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    minHeight: MIN_TOUCH_TARGET,
  },
  box: {
    width: 24,
    height: 24,
    borderWidth: 1,
    borderRadius: RADIUS.small,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { flex: 1 },
  error: { marginTop: FORM_SPACING.labelGap, marginLeft: 24 + SPACE["3"] },
});
