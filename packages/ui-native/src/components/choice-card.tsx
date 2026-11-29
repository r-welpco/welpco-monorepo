import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FORM_SPACING, RADIUS, SPACE } from "../theme/tokens";
import { Text } from "./text";

export interface ChoiceGroupProps {
  /** Announced as the radio group's name. */
  accessibilityLabel: string;
  error?: string | null;
  children: ReactNode;
}

/** Radio group of `ChoiceCard`s (e.g. role selection). */
export function ChoiceGroup({ accessibilityLabel, error, children }: ChoiceGroupProps) {
  return (
    <View>
      <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={styles.group}>
        {children}
      </View>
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

export interface ChoiceCardProps {
  title: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}

/**
 * Selectable tile. Selected state uses the 2px active border reserved for
 * selectable tiles (bible §12.2) plus a filled radio dot, so color isn't the
 * only signal (§5.5).
 */
export function ChoiceCard({ title, description, selected, onPress, disabled }: ChoiceCardProps) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const borderColor = selected ? primary[8] : colors.border;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor,
          outlineColor: borderColor,
          outlineWidth: selected ? 1 : 0,
          backgroundColor: selected ? primary[2] : pressed ? colors.roles.neutral[2] : colors.surface,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={styles.body}>
        <Text weight="medium">{title}</Text>
        {description ? (
          <Text size="2" color="muted">
            {description}
          </Text>
        ) : null}
      </View>
      <View style={[styles.radio, { borderColor: selected ? primary[9] : colors.borderStrong }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: primary[9] }]} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE["3"] },
  error: { marginTop: FORM_SPACING.helperGap },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    padding: SPACE["4"],
    borderWidth: 1,
    borderRadius: RADIUS.large,
  },
  body: { flex: 1, gap: SPACE["1"] },
  radio: {
    width: 22,
    height: 22,
    borderRadius: RADIUS.full,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 10, height: 10, borderRadius: RADIUS.full },
});
