import { StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { IconButton } from "./icon";
import { Text } from "./text";

export interface StepHeaderProps {
  /** 1-based. */
  current: number;
  total: number;
  /** Already-formatted, e.g. "Step 2 of 3". */
  stepLabel: string;
  onBack?: () => void;
  backLabel: string;
}

/** Wizard header: Back, "Step X of Y", and a segmented progress bar. */
export function StepHeader({ current, total, stepLabel, onBack, backLabel }: StepHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      {onBack ? (
        <IconButton icon="chevron-back" variant="surface" accessibilityLabel={backLabel} onPress={onBack} />
      ) : null}
      <View style={styles.progress}>
        <Text size="2" weight="semibold" color="primary" accessible={false}>
          {stepLabel}
        </Text>
        <View
          style={styles.segments}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={stepLabel}
          accessibilityValue={{ min: 0, max: total, now: current }}
        >
          {Array.from({ length: total }, (_, i) => (
            <View
              key={i}
              style={[
                styles.segment,
                { backgroundColor: i < current ? colors.roles.primary[9] : colors.roles.neutral[4] },
              ]}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], minHeight: 44 },
  progress: { flex: 1, gap: SPACE["2"] },
  segments: { flexDirection: "row", gap: SPACE["1"] },
  segment: { flex: 1, height: 6, borderRadius: RADIUS.full },
});
