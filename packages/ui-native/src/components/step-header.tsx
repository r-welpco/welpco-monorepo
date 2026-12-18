import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { DURATION, RADIUS, SPACE } from "../theme/tokens";
import { useReducedMotion } from "./internal";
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
  const reduced = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduced) {
      fill.setValue(1);
      return;
    }
    fill.setValue(0);
    const animation = Animated.timing(fill, {
      toValue: 1,
      duration: DURATION.standard,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [current, fill, reduced]);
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
              style={[styles.segment, { backgroundColor: i + 1 < current ? colors.roles.primary[9] : colors.roles.neutral[4] }]}
            >
              {i + 1 === current ? (
                <Animated.View
                  style={[styles.segment, styles.fill, { backgroundColor: colors.roles.primary[9], transform: [{ scaleX: fill }] }]}
                />
              ) : null}
            </View>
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
  fill: { transformOrigin: "left" },
});
