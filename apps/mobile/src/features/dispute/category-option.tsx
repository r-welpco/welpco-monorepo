import { Pressable, StyleSheet, View } from "react-native";
import { Icon, RADIUS, SPACE, Text, useTheme, type IconName } from "@welpco/ui-native";
import type { DisputeCategory } from "./dispute-form";

export const CATEGORY_ICONS: Record<DisputeCategory, IconName> = {
  no_show: "person-remove-outline",
  quality: "construct-outline",
  overcharge: "cash-outline",
  safety: "shield-outline",
  other: "ellipsis-horizontal-circle-outline",
};

export interface CategoryOptionProps {
  category: DisputeCategory;
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
}

/**
 * Radio card with an icon: same selected treatment as the kit's ChoiceCard
 * (2pt active border plus a filled dot, so color isn't the only signal).
 */
export function CategoryOption({ category, title, description, selected, onPress }: CategoryOptionProps) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const tone = category === "safety" ? colors.roles.danger : primary;
  const borderColor = selected ? primary[9] : colors.border;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${description}`}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor,
          outlineColor: borderColor,
          outlineWidth: selected ? 1 : 0,
          backgroundColor: selected ? primary[3] : pressed ? colors.roles.neutral[2] : colors.surface,
        },
      ]}
    >
      <View style={[styles.glyph, { backgroundColor: tone[3] }]}>
        <Icon name={CATEGORY_ICONS[category]} size={20} color={tone[11]} />
      </View>
      <View style={styles.body}>
        <Text weight="semibold">{title}</Text>
        <Text size="2" color="muted">
          {description}
        </Text>
      </View>
      <View style={[styles.radio, { borderColor: selected ? primary[9] : colors.borderStrong }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: primary[9] }]} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    padding: SPACE["4"],
    borderRadius: RADIUS.large,
    borderWidth: 1,
  },
  glyph: { width: 40, height: 40, borderRadius: RADIUS.medium, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, gap: SPACE["1"] },
  radio: { width: 22, height: 22, borderRadius: RADIUS.full, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: RADIUS.full },
});
