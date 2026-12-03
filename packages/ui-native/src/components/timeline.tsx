import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { Icon } from "./icon";
import { Text } from "./text";

export interface TimelineItem {
  title: string;
  description?: string;
  /** done = filled check, current = ringed dot, todo = empty. Ignored when `numbered`. */
  state?: "done" | "current" | "todo";
}

export interface TimelineProps {
  items: readonly TimelineItem[];
  /** Show 1, 2, 3 in soft discs instead of progress states ("what happens next"). */
  numbered?: boolean;
  style?: StyleProp<ViewStyle>;
}

const DOT = 28;

/** Vertical list of steps joined by a line. */
export function Timeline({ items, numbered = false, style }: TimelineProps) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  return (
    <View style={style}>
      {items.map((item, i) => {
        const last = i === items.length - 1;
        const state = item.state ?? "todo";
        return (
          <View
            key={i}
            accessible
            accessibilityLabel={[item.title, item.description].filter(Boolean).join(". ")}
            style={styles.row}
          >
            <View style={styles.rail}>
              {numbered ? (
                <View style={[styles.dot, { backgroundColor: primary[3] }]}>
                  <Text size="2" weight="semibold" color="primary">
                    {String(i + 1)}
                  </Text>
                </View>
              ) : state === "done" ? (
                <View style={[styles.dot, { backgroundColor: primary[9] }]}>
                  <Icon name="checkmark" size={16} color={colors.contrast.primary} />
                </View>
              ) : (
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: colors.surface,
                      borderWidth: state === "current" ? 8 : 2,
                      borderColor: state === "current" ? primary[9] : colors.borderStrong,
                    },
                  ]}
                />
              )}
              {last ? null : (
                <View
                  style={[styles.line, { backgroundColor: !numbered && state === "done" ? primary[9] : colors.border }]}
                />
              )}
            </View>
            <View style={[styles.body, last ? null : styles.gap]}>
              <Text weight={item.description ? "semibold" : "regular"}>{item.title}</Text>
              {item.description ? (
                <Text size="2" color="muted">
                  {item.description}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: SPACE["3"] + 2 },
  rail: { alignItems: "center" },
  dot: { width: DOT, height: DOT, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" },
  line: { flex: 1, width: 2, marginVertical: SPACE["1"], minHeight: SPACE["2"] },
  body: { flex: 1, gap: 2, paddingTop: 2 },
  gap: { paddingBottom: SPACE["4"] },
});
