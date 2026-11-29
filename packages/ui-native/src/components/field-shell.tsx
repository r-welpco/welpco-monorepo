import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FORM_SPACING } from "../theme/tokens";
import { Text } from "./text";

export interface FieldShellProps {
  /** Medium-weight label above the control (bible §16.0). */
  label: string;
  required?: boolean;
  helper?: string;
  /** Specific, actionable message (bible §16.2). Replaces the helper. */
  error?: string | null;
  /** Right-aligned note on the helper row, e.g. a character counter. */
  aside?: string;
  children: ReactNode;
}

/** Label, control, and helper/error rows shared by every field. */
export function FieldShell({ label, required, helper, error, aside, children }: FieldShellProps) {
  return (
    <View>
      <Text size="2" weight="medium" style={styles.label}>
        {label}
        {required ? (
          <Text
            size="2"
            weight="medium"
            color="danger"
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {" *"}
          </Text>
        ) : null}
      </Text>
      {children}
      {error || helper || aside ? (
        <View style={styles.helperRow}>
          {error ? (
            <Text
              size="2"
              color="danger"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.helperText}
            >
              {error}
            </Text>
          ) : (
            <Text size="2" color="muted" style={styles.helperText}>
              {helper ?? ""}
            </Text>
          )}
          {aside ? (
            <Text size="2" color="muted">
              {aside}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Border color for a control: error > focused > default. */
export function useFieldBorder(focused: boolean, error?: string | null) {
  const { colors } = useTheme();
  const color = error
    ? colors.roles.danger[8]
    : focused
      ? colors.roles.primary[8]
      : colors.borderStrong;
  // Focus/error ring: 2px total, the only place 2px is allowed (bible §12.2).
  return {
    borderColor: color,
    outlineColor: color,
    outlineWidth: focused || error ? 1 : 0,
  } as const;
}

const styles = StyleSheet.create({
  label: { marginBottom: FORM_SPACING.labelGap },
  helperRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginTop: FORM_SPACING.helperGap,
  },
  helperText: { flex: 1 },
});
