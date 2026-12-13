import { StyleSheet, View } from "react-native";
import { RADIUS, SPACE, Text, useTheme } from "@welpco/ui-native";
import type { TimelineEvent, TimelineKey } from "./timeline";

export interface TimelineListProps {
  events: readonly TimelineEvent[];
  label: (key: TimelineKey) => string;
  formatAt: (iso: string) => string;
}

/** Vertical history: a dot per event joined by a line; cancellations in the danger color. */
export function TimelineList({ events, label, formatAt }: TimelineListProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {events.map((event, index) => {
        const last = index === events.length - 1;
        const dot = event.terminal ? colors.roles.danger[9] : colors.roles.primary[9];
        return (
          <View
            key={`${event.key}-${event.at}`}
            style={styles.row}
            accessible
            accessibilityLabel={`${label(event.key)}, ${formatAt(event.at)}`}
          >
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: dot }]} />
              {!last ? <View style={[styles.line, { backgroundColor: colors.roles.neutral[6] }]} /> : null}
            </View>
            <View style={[styles.body, !last ? styles.bodySpaced : null]}>
              <Text weight="semibold" color={event.terminal ? "danger" : "default"}>
                {label(event.key)}
              </Text>
              <Text size="2" color="muted">
                {formatAt(event.at)}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const DOT = 12;

const styles = StyleSheet.create({
  box: { borderRadius: RADIUS.large, borderWidth: 1, padding: SPACE["4"] },
  row: { flexDirection: "row", gap: SPACE["3"] },
  rail: { width: DOT, alignItems: "center", paddingTop: 6 },
  dot: { width: DOT, height: DOT, borderRadius: RADIUS.full },
  line: { width: 2, flex: 1, marginTop: SPACE["1"] },
  body: { flex: 1, gap: SPACE["1"] },
  bodySpaced: { paddingBottom: SPACE["4"] },
});
