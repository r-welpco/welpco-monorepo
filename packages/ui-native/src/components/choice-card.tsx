import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FORM_SPACING, RADIUS, SPACE } from "../theme/tokens";
import { Icon, type IconName } from "./icon";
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
  /** Leading icon tile, e.g. for the role cards. */
  icon?: IconName;
  /** Short example pills under the description, e.g. "Cleaning", "Dog walks". */
  examples?: readonly string[];
  /** Trailing value beside the title, e.g. "$32/h". */
  value?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}

/**
 * Selectable tile. Selected state uses the 2px active border reserved for
 * selectable tiles plus a filled radio dot, so color isn't the
 * only signal.
 */
export function ChoiceCard({ title, description, icon, examples, value, selected, onPress, disabled }: ChoiceCardProps) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const borderColor = selected ? primary[9] : colors.border;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={[title, value, description].filter(Boolean).join(". ")}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor,
          outlineColor: borderColor,
          outlineWidth: selected ? 1 : 0,
          backgroundColor: selected ? primary[3] : pressed ? colors.roles.neutral[2] : colors.surface,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={[styles.radio, { borderColor: selected ? primary[9] : colors.borderStrong, backgroundColor: colors.surface }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: primary[9] }]} /> : null}
      </View>
      {icon ? (
        <View style={[styles.tile, { backgroundColor: selected ? primary[9] : primary[3] }]}>
          <Icon name={icon} size={20} color={selected ? colors.contrast.primary : primary[11]} />
        </View>
      ) : null}
      <View style={styles.body}>
        <Text weight="semibold">{title}</Text>
        {description ? (
          <Text size="2" color="muted">
            {description}
          </Text>
        ) : null}
        {examples?.length ? (
          <View style={styles.examples}>
            {examples.map((example) => (
              <View key={example} style={[styles.example, { backgroundColor: selected ? colors.surface : primary[3] }]}>
                <Text size="1" weight="medium" color="primary">
                  {example}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      {value ? (
        <Text weight="semibold" size="2" color="primary" style={styles.value}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  value: { maxWidth: "45%", textAlign: "right", fontVariant: ["tabular-nums"] },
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
  body: { flex: 1, gap: 2 },
  examples: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"], marginTop: SPACE["2"] },
  example: { paddingHorizontal: SPACE["2"], paddingVertical: 2, borderRadius: RADIUS.full },
  tile: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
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
