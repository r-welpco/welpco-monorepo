import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { DURATION, RADIUS } from "../theme/tokens";
import { useReducedMotion } from "./internal";

export interface ProgressBarProps {
  /** 0..1 (clamped). */
  value: number;
  color?: SemanticRole;
  /** Spoken name, e.g. "Account setup". */
  accessibilityLabel: string;
  /** Spoken value override, e.g. "2 of 4 steps done". Defaults to a percentage. */
  accessibilityValueText?: string;
  /** "1" = 4pt track (default), "2" = 8pt. */
  size?: "1" | "2";
  style?: StyleProp<ViewStyle>;
}

/** Determinate progress. The fill slides with a transform, never width (bible §10.3). */
export function ProgressBar({
  value,
  color = "primary",
  accessibilityLabel,
  accessibilityValueText,
  size = "1",
  style,
}: ProgressBarProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const [width, setWidth] = useState(0);
  const [progress] = useState(() => new Animated.Value(clamped));

  useEffect(() => {
    if (reduced) {
      progress.setValue(clamped);
      return;
    }
    Animated.timing(progress, {
      toValue: clamped,
      duration: DURATION.slow,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [clamped, progress, reduced]);

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  const percent = Math.round(clamped * 100);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent, text: accessibilityValueText ?? `${percent}%` }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[
        styles.track,
        { height: size === "1" ? 4 : 8, backgroundColor: colors.roles.neutral[4] },
        style,
      ]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.fill,
          {
            backgroundColor: colors.roles[color][9],
            // Hidden until measured so the bar never flashes full.
            opacity: width ? 1 : 0,
            transform: [{ translateX }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: RADIUS.full, overflow: "hidden", width: "100%" },
  fill: { borderRadius: RADIUS.full },
});
