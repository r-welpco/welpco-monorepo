import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { RADIUS, SPACE } from "../theme/tokens";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";
import { Heading, Text } from "./text";

export interface EmptyStateProps {
  /** Decorative artwork for full-screen states. Replaces the small icon disc. */
  illustration?: ReactNode;
  icon?: IconName;
  /** Tint of the icon disc (default primary). */
  color?: SemanticRole;
  /** Short and not apologetic: "No bookings yet". */
  title: string;
  /** One sentence: what will appear here, or what to do next. */
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  /** Tighter spacing for use inside a card or section rather than a whole screen. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Icon, headline, one sentence and an optional next step. */
export function EmptyState({
  illustration,
  icon,
  color = "primary",
  title,
  message,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false,
  style,
}: EmptyStateProps) {
  const { colors } = useTheme();
  const tint = colors.roles[color];
  const disc = compact ? 56 : 72;
  return (
    <View style={[styles.container, { paddingVertical: compact ? SPACE["5"] : SPACE["8"] }, style]}>
      {illustration ?? (icon ? (
        <View
          style={[
            styles.disc,
            { width: disc, height: disc, backgroundColor: tint[3], borderColor: tint[5] },
          ]}
        >
          <View pointerEvents="none" style={[styles.halo, { borderColor: tint[2] }]} />
          {color === "primary" ? (
            <>
              <View style={[styles.sprig, { borderColor: tint[7] }]}>
                <View style={[styles.leaf, styles.lowerLeaf, { backgroundColor: tint[7] }]} />
                <View style={[styles.leaf, styles.innerLeaf, { backgroundColor: tint[10] }]} />
              </View>
              <View style={[styles.leaf, { backgroundColor: tint[11] }]} />
              <View style={[styles.leaf, styles.upperLeaf, { backgroundColor: tint[6] }]} />
            </>
          ) : null}
          <Icon name={icon} size={compact ? 26 : 32} color={tint[11]} />
        </View>
      ) : null)}
      <View style={styles.copy}>
        <Heading size={compact ? "4" : "5"} align="center">
          {title}
        </Heading>
        {message ? (
          <Text color="muted" align="center">
            {message}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <View style={styles.actions}>
          <Button onPress={onAction} size={compact ? "2" : "3"} style={styles.action}>
            {actionLabel}
          </Button>
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="ghost" size="2" onPress={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: SPACE["4"],
    paddingHorizontal: SPACE["4"],
  },
  leaf: {
    position: "absolute", width: 12, height: 7, top: 0, right: -8,
    borderTopLeftRadius: 10, borderBottomRightRadius: 10,
  },
  sprig: {
    position: "absolute", left: -25, bottom: 0, width: 25, height: 22,
    borderBottomLeftRadius: 24, borderLeftWidth: 2, borderBottomWidth: 2,
  },
  lowerLeaf: { top: 4, right: 22, transform: [{ rotate: "45deg" }] },
  innerLeaf: { top: 2, right: 8, transform: [{ rotate: "-30deg" }] },
  upperLeaf: { top: -7, right: 1, transform: [{ rotate: "-52deg" }] },
  halo: {
    position: "absolute",
    inset: -7,
    borderRadius: RADIUS.full,
    borderWidth: 6,
  },
  disc: {
    borderRadius: RADIUS.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { gap: SPACE["2"], maxWidth: 340, alignItems: "center" },
  actions: { alignItems: "center", gap: SPACE["1"], marginTop: SPACE["2"] },
  action: { maxWidth: "100%" },
});
