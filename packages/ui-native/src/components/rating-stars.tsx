import { useState } from "react";
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FORM_SPACING, SPACE } from "../theme/tokens";
import { Icon, type IconName } from "./icon";
import { haptic, useReducedMotion } from "./internal";
import { Text } from "./text";

interface CommonProps {
  /** Spoken name: for display, the full phrase ("Rated 4.9 out of 5, 128 reviews"); for input, the question. */
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

export interface RatingStarsDisplayProps extends CommonProps {
  /** 0..5; rounded to the nearest half star for drawing. */
  value: number;
  onChange?: undefined;
  /**
   * - stars (default): five stars, then the number and count.
   * - compact: one star, number and count — for list rows and cards.
   */
  variant?: "stars" | "compact";
  /** BCP 47 locale for the number (one decimal in compact mode, two otherwise). Omit to hide it. */
  locale?: string;
  /** Already formatted, e.g. "128 reviews". */
  countLabel?: string;
  /** Star size in points (default 16). */
  size?: number;
}

export interface RatingStarsInputProps extends CommonProps {
  /** 1..5, or null when not rated yet. */
  value: number | null;
  onChange: (value: 1 | 2 | 3 | 4 | 5) => void;
  /** Spoken value per star count, e.g. (n) => `${n} stars`. */
  starLabel: (stars: number) => string;
  error?: string | null;
  disabled?: boolean;
  /** Star size in points (default 40). */
  size?: number;
}

export type RatingStarsProps = RatingStarsDisplayProps | RatingStarsInputProps;

/**
 * Star rating. Without `onChange` it's a read-only display with half stars;
 * with `onChange` it's a 1–5 input of large tappable stars.
 */
export function RatingStars(props: RatingStarsProps) {
  return props.onChange ? <RatingInput {...props} /> : <RatingDisplay {...props} />;
}

function starGlyph(fill: number): IconName {
  if (fill >= 1) return "star";
  if (fill >= 0.5) return "star-half";
  return "star-outline";
}

function RatingDisplay({
  value,
  variant = "stars",
  locale,
  countLabel,
  size = 16,
  accessibilityLabel,
  style,
}: RatingStarsDisplayProps) {
  const { colors } = useTheme();
  const star = colors.roles.warning[9];
  const rounded = Math.round(Math.min(5, Math.max(0, value)) * 2) / 2;
  const digits = variant === "compact" ? 1 : 2;
  const number = locale
    ? new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
    : null;
  const textSize = size >= 20 ? "3" : "2";

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      style={[styles.row, style]}
    >
      <View style={styles.stars}>
        {variant === "compact" ? (
          <Icon name="star" size={size} color={star} />
        ) : (
          [1, 2, 3, 4, 5].map((i) => (
            <Icon
              key={i}
              name={starGlyph(rounded - (i - 1))}
              size={size}
              color={rounded - (i - 1) > 0 ? star : colors.roles.neutral[8]}
            />
          ))
        )}
      </View>
      {number ? (
        <Text size={textSize} weight="medium" style={styles.tabular}>
          {number}
        </Text>
      ) : null}
      {countLabel ? (
        <Text size={textSize} color="muted">
          {number ? `· ${countLabel}` : countLabel}
        </Text>
      ) : null}
    </View>
  );
}

function RatingInput({
  value,
  onChange,
  starLabel,
  error,
  disabled = false,
  size = 40,
  accessibilityLabel,
  style,
}: RatingStarsInputProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const current = value ?? 0;
  const [scales] = useState(() => [1, 2, 3, 4, 5].map(() => new Animated.Value(1)));

  function select(n: 1 | 2 | 3 | 4 | 5) {
    if (disabled) return;
    haptic.selection();
    onChange(n);
    if (reduced) return;
    // A small ripple across the filled stars confirms the choice.
    Animated.stagger(
      35,
      scales.slice(0, n).map((s) =>
        Animated.sequence([
          Animated.timing(s, { toValue: 1.18, duration: 90, useNativeDriver: true }),
          Animated.spring(s, { toValue: 1, useNativeDriver: true, friction: 4, tension: 160 }),
        ]),
      ),
    ).start();
  }

  return (
    <View style={style}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={error ?? undefined}
        accessibilityState={{ disabled }}
        accessibilityValue={{ min: 0, max: 5, now: current, text: current ? starLabel(current) : undefined }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "increment" && current < 5) {
            select((current + 1) as 1 | 2 | 3 | 4 | 5);
          } else if (e.nativeEvent.actionName === "decrement" && current > 1) {
            select((current - 1) as 1 | 2 | 3 | 4 | 5);
          }
        }}
        style={[styles.inputRow, { opacity: disabled ? 0.5 : 1 }]}
      >
        {([1, 2, 3, 4, 5] as const).map((n) => {
          const filled = n <= current;
          return (
            <Pressable
              key={n}
              onPress={() => select(n)}
              disabled={disabled}
              hitSlop={4}
              style={[styles.starHit, { width: size + SPACE["2"], height: size + SPACE["2"] }]}
            >
              <Animated.View style={{ transform: [{ scale: scales[n - 1] }] }}>
                <Icon
                  name={filled ? "star" : "star-outline"}
                  size={size}
                  color={filled ? colors.roles.warning[9] : colors.roles.neutral[8]}
                />
              </Animated.View>
            </Pressable>
          );
        })}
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

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] + 2, flexWrap: "wrap" },
  stars: { flexDirection: "row", gap: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  inputRow: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] },
  starHit: { alignItems: "center", justifyContent: "center" },
  error: { marginTop: FORM_SPACING.helperGap },
});
