import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, RADIUS, SPACE } from "../theme/tokens";
import { haptic, useReducedMotion } from "./internal";
import { Text } from "./text";

export interface Segment<T extends string = string> {
  value: T;
  label: string;
  /** Optional count shown after the label, e.g. pending items. */
  count?: number;
}

export interface SegmentedControlProps<T extends string = string> {
  /** 2–4 segments; more belong in chips or a list. */
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the tab list for screen readers, e.g. "Booking status". */
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

const INSET = 2;

/** iOS-style segmented tabs with a sliding thumb (spring, native driver). */
export function SegmentedControl<T extends string = string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
  style,
}: SegmentedControlProps<T>) {
  const { colors, scheme } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, segments.findIndex((s) => s.value === value));
  const segmentWidth = width > 0 ? (width - INSET * 2) / segments.length : 0;
  const [position] = useState(() => new Animated.Value(index));

  useEffect(() => {
    if (reduced) {
      position.setValue(index);
      return;
    }
    Animated.spring(position, {
      toValue: index,
      useNativeDriver: true,
      damping: 22,
      stiffness: 260,
      mass: 0.9,
    }).start();
  }, [index, position, reduced]);

  const translateX = position.interpolate({
    inputRange: [0, Math.max(1, segments.length - 1)],
    outputRange: [0, segmentWidth * Math.max(1, segments.length - 1)],
  });

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: scheme === "light" ? "#efece4" : colors.roles.neutral[3] }, style]}
    >
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: segmentWidth,
              backgroundColor: scheme === "light" ? colors.surface : colors.roles.neutral[6],
              transform: [{ translateX }],
            },
            scheme === "light" ? styles.thumbShadow : null,
          ]}
        />
      ) : null}
      {segments.map((segment, i) => {
        const selected = i === index;
        const label = segment.count != null ? `${segment.label}, ${segment.count}` : segment.label;
        return (
          <Pressable
            key={segment.value}
            onPress={() => {
              if (selected) return;
              haptic.selection();
              onChange(segment.value);
            }}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.segment, { opacity: pressed && !selected ? 0.6 : 1 }]}
          >
            <Text
              size="2"
              weight={selected ? "semibold" : "medium"}
              numberOfLines={1}
              style={{ color: selected ? colors.roles.primary[11] : colors.textMuted }}
            >
              {segment.label}
            </Text>
            {segment.count != null ? (
              <View
                style={[
                  styles.count,
                  { backgroundColor: selected ? colors.roles.primary[9] : colors.roles.neutral[5] },
                ]}
              >
                <Text
                  size="1"
                  weight="medium"
                  style={{ color: selected ? colors.contrast.primary : colors.text }}
                >
                  {String(segment.count)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: INSET,
    borderRadius: RADIUS.medium + INSET,
    minHeight: MIN_TOUCH_TARGET,
  },
  thumb: {
    position: "absolute",
    top: INSET,
    bottom: INSET,
    left: INSET,
    borderRadius: RADIUS.medium,
  },
  thumbShadow: {
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.12), 0 1px 1px rgba(0, 0, 0, 0.04)",
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACE["1"] + 2,
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["2"],
  },
  count: {
    minWidth: 20,
    paddingHorizontal: 6,
    borderRadius: RADIUS.full,
    alignItems: "center",
  },
});
