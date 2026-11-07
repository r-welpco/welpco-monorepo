import { Fragment } from "react";
import { StyleSheet, View } from "react-native";
import { Divider, RADIUS, SPACE, Text, useTheme } from "@welpco/ui-native";

export interface InfoRow {
  key: string;
  label?: string;
  value: string;
}

/** Stacked label/value rows on the grouped surface; wraps long answers instead of truncating. */
export function InfoCard({ header, rows }: { header?: string; rows: readonly InfoRow[] }) {
  const { colors, scheme } = useTheme();
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      {header ? (
        <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.header}>
          {header}
        </Text>
      ) : null}
      <View
        style={[
          styles.box,
          { backgroundColor: colors.surface, borderColor: colors.border },
          scheme === "light" ? styles.raised : null,
        ]}
      >
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 ? <Divider /> : null}
            <View
              style={styles.row}
              accessible
              accessibilityLabel={row.label ? `${row.label}, ${row.value}` : row.value}
            >
              {row.label ? (
                <Text size="2" color="muted">
                  {row.label}
                </Text>
              ) : null}
              <Text selectable>{row.value}</Text>
            </View>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["2"] },
  header: { paddingHorizontal: SPACE["4"] },
  box: { borderRadius: RADIUS.large, borderWidth: 1, overflow: "hidden" },
  raised: { boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06)" },
  row: { paddingHorizontal: SPACE["4"], paddingVertical: SPACE["3"], gap: 2 },
});
