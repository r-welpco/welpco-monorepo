import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { SPACE } from "../theme/tokens";
import { Text, type TextColor } from "./text";

export interface StatProps {
  label: string;
  /** Already formatted, e.g. "$1,234.00" or "4.92". */
  value: string;
  /**
   * - stacked (default): small muted label above a large value.
   * - inline: label left, value right — receipt and summary lines.
   */
  layout?: "stacked" | "inline";
  /** Bold, larger inline value for totals. */
  emphasis?: boolean;
  /** Small note under a stacked value, e.g. "+12% this month". */
  hint?: string;
  valueColor?: TextColor;
  style?: StyleProp<ViewStyle>;
}

/** Label/value pair, read as one phrase by screen readers. */
export function Stat({
  label,
  value,
  layout = "stacked",
  emphasis = false,
  hint,
  valueColor = "default",
  style,
}: StatProps) {
  const a11y = { accessible: true, accessibilityLabel: `${label}: ${value}${hint ? `, ${hint}` : ""}` };

  if (layout === "inline") {
    return (
      <View {...a11y} style={[styles.inline, style]}>
        <Text size={emphasis ? "3" : "2"} weight={emphasis ? "medium" : "regular"} color={emphasis ? "default" : "muted"} style={styles.inlineLabel}>
          {label}
        </Text>
        <Text
          size={emphasis ? "4" : "2"}
          weight={emphasis ? "semibold" : "medium"}
          color={valueColor}
          style={[styles.tabular, styles.inlineValue]}
        >
          {value}
        </Text>
      </View>
    );
  }

  return (
    <View {...a11y} style={[styles.stacked, style]}>
      <Text size="2" color="muted">
        {label}
      </Text>
      <Text size={emphasis ? "7" : "6"} weight="semibold" color={valueColor} style={styles.tabular}>
        {value}
      </Text>
      {hint ? (
        <Text size="1" color="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stacked: { gap: 2 },
  inline: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: SPACE["4"],
  },
  inlineLabel: { flex: 1 },
  inlineValue: { maxWidth: "60%", textAlign: "right" },
  tabular: { fontVariant: ["tabular-nums"] },
});
