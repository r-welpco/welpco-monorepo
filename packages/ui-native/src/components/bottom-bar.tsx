import { Children, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER, SPACE } from "../theme/tokens";
import { Text } from "./text";

export interface BottomBarProps {
  /** The primary action(s), usually one `Button` (or two side by side). */
  children: ReactNode;
  /** Short line above the actions, e.g. "Total $96.00 · 2 hours". Text or custom node. */
  summary?: ReactNode;
  /** Content beside a single action (left half), e.g. a two-line price. Replaces `summary`. */
  aside?: ReactNode;
  /** Lay several children out in a row (equal widths) instead of stacked. */
  row?: boolean;
  /** Pads for the home indicator (default true). Pass false when a parent already does. */
  safeArea?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Sticky footer for a screen's primary action, with a top hairline and the
 * bottom safe-area inset. Pass it to `Screen`'s `footer` so it stays put
 * while content scrolls and rides above the keyboard.
 */
export function BottomBar({ children, summary, aside, row = false, safeArea = true, style }: BottomBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: safeArea ? Math.max(insets.bottom, SPACE["3"]) : SPACE["3"],
        },
        style,
      ]}
    >
      {aside != null ? (
        <View style={styles.asideRow}>
          <View style={styles.cell}>{aside}</View>
          <View style={styles.cell}>{children}</View>
        </View>
      ) : null}
      {aside == null && summary != null ? (
        typeof summary === "string" ? (
          <Text size="2" color="muted" align="center">
            {summary}
          </Text>
        ) : (
          summary
        )
      ) : null}
      {aside != null ? null : row ? (
        <View style={styles.row}>
          {Children.map(children, (child) => (
            <View style={styles.cell}>{child}</View>
          ))}
        </View>
      ) : (
        <View style={styles.stack}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: PAGE_GUTTER,
    paddingTop: SPACE["3"],
    gap: SPACE["2"],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stack: { gap: SPACE["2"] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["3"] },
  cell: { flexGrow: 1, flexBasis: 116, minWidth: 0 },
  asideRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["3"] },
});
