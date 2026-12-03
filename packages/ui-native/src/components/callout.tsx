import { StyleSheet, View, type ViewProps } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { Text } from "./text";

export type CalloutTone = Extract<SemanticRole, "info" | "success" | "warning" | "danger">;

export interface CalloutProps extends Omit<ViewProps, "children"> {
  /** Semantic tone (bible §5.1). */
  tone?: CalloutTone;
  title?: string;
  children: string;
}

/** Color is never the only signal (bible §5.5): each tone also carries a glyph. */
const GLYPH: Record<CalloutTone, string> = {
  info: "i",
  success: "✓",
  warning: "!",
  danger: "!",
};

export function Callout({ tone = "info", title, children, style, ...rest }: CalloutProps) {
  const { colors } = useTheme();
  const scale = colors.roles[tone];
  const urgent = tone === "danger" || tone === "warning";
  return (
    <View
      {...rest}
      accessibilityRole={urgent ? "alert" : "summary"}
      style={[styles.box, { backgroundColor: scale[3], borderColor: scale[6] }, style]}
    >
      <View
        style={[styles.glyph, { backgroundColor: scale[9] }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text size="1" weight="semibold" style={{ color: colors.contrast[tone] }}>
          {GLYPH[tone]}
        </Text>
      </View>
      <View style={styles.body}>
        {title ? (
          <Text size="2" weight="medium" color={tone}>
            {title}
          </Text>
        ) : null}
        <Text size="2" color={tone}>
          {children}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    gap: SPACE["3"],
    padding: SPACE["3"],
    borderRadius: RADIUS.medium,
    borderWidth: 1,
  },
  glyph: {
    width: 20,
    height: 20,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  body: { flex: 1, gap: SPACE["1"] },
});
