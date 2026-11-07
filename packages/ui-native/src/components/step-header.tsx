import { StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { Button } from "./button";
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
      <View style={styles.row}>
        {onBack ? (
          <Button variant="ghost" color="neutral" size="2" onPress={onBack} style={styles.back}>
            {`‹ ${backLabel}`}
          </Button>
        ) : (
          <View />
        )}
        <Text size="2" color="muted">
          {stepLabel}
        </Text>
      </View>
      <View
        style={styles.segments}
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
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACE["2"] },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 40 },
  back: { paddingHorizontal: SPACE["2"], marginLeft: -SPACE["2"] },
  segments: { flexDirection: "row", gap: SPACE["1"] },
  segment: { flex: 1, height: 4, borderRadius: RADIUS.full },
});
