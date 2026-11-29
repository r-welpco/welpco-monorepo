import { useEffect } from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE, TEXT_SIZE, type TextSize } from "../theme/tokens";
import { useReducedMotion } from "./internal";

/*
 * Every skeleton on screen pulses from one shared native-driven loop, so
 * blocks stay in phase (a single calm "breathing" rather than flicker) and a
 * long list costs one animation, not one per row.
 */
const pulse = new Animated.Value(0);
let pulseLoop: Animated.CompositeAnimation | null = null;
let pulseUsers = 0;

function acquirePulse() {
  pulseUsers += 1;
  if (!pulseLoop) {
    pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    pulseLoop.start();
  }
  return () => {
    pulseUsers -= 1;
    if (pulseUsers === 0 && pulseLoop) {
      pulseLoop.stop();
      pulseLoop = null;
      pulse.setValue(0);
    }
  };
}

const PULSE_OPACITY = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] });

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  /** Radius token or points. Use "full" for avatar circles. */
  radius?: keyof typeof RADIUS | number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Placeholder block that matches the final layout (bible §17.4). Hidden from
 * screen readers; wrap a loading region in `accessibilityState={{ busy: true }}`
 * with a label such as "Loading bookings".
 */
export function Skeleton({ width = "100%", height = 16, radius = "medium", style }: SkeletonProps) {
  const { colors, scheme } = useTheme();
  const reduced = useReducedMotion();
  useEffect(() => (reduced ? undefined : acquirePulse()), [reduced]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius: typeof radius === "number" ? radius : RADIUS[radius],
          backgroundColor: colors.roles.neutral[scheme === "light" ? 4 : 5],
          opacity: reduced ? 1 : PULSE_OPACITY,
        },
        style,
      ]}
    />
  );
}

export interface SkeletonTextProps {
  /** Number of lines (default 3). */
  lines?: number;
  /** Text size the lines stand in for, so the block height matches. */
  size?: TextSize;
  /** Width of the last line, to read like a paragraph (default "60%"). */
  lastLineWidth?: DimensionValue;
  style?: StyleProp<ViewStyle>;
}

/** Lines of text-height skeleton bars at the text's own line height. */
export function SkeletonText({ lines = 3, size = "3", lastLineWidth = "60%", style }: SkeletonTextProps) {
  const { fontSize, lineHeight } = TEXT_SIZE[size];
  const bar = Math.round(fontSize * 0.75);
  const gap = lineHeight - bar;
  return (
    <View style={[{ gap, paddingVertical: gap / 2 }, style]}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          height={bar}
          radius="small"
          width={i === lines - 1 && lines > 1 ? lastLineWidth : "100%"}
        />
      ))}
    </View>
  );
}

/** Ready-made skeleton for a `ListItem` with an avatar or icon (3 of these per list, §17.4). */
export function SkeletonListItem({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
      <Skeleton width={40} height={40} radius="full" />
      <View style={styles.body}>
        <Skeleton width="55%" height={14} radius="small" />
        <Skeleton width="80%" height={12} radius="small" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    paddingHorizontal: SPACE["4"],
    paddingVertical: SPACE["3"],
  },
  body: { flex: 1, gap: SPACE["2"] },
});
