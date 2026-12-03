import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, RADIUS, SPACE } from "../theme/tokens";
import { Icon, IconButton, type IconName } from "./icon";
import { usePressScale } from "./internal";
import { Text } from "./text";

export type BannerTone = SemanticRole;

const DEFAULT_ICON: Record<BannerTone, IconName> = {
  primary: "sparkles",
  neutral: "information-circle",
  info: "information-circle",
  success: "checkmark-circle",
  warning: "warning",
  danger: "alert-circle",
};

export interface BannerProps {
  title: string;
  message?: string;
  tone?: BannerTone;
  /** Defaults to a glyph per tone, so color is never the only signal (§5.5). */
  icon?: IconName;
  /** Text action under the message, e.g. "Add payment method". */
  actionLabel?: string;
  onAction?: () => void;
  /** Makes the whole banner one tap target (with a chevron) instead of a text action. */
  onPress?: () => void;
  /** Shows a close button. Requires `dismissLabel`. */
  onDismiss?: () => void;
  dismissLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Inline, actionable callout: "Finish setting up your account", "Payment
 * failed — update your card". For passive notes use `Callout`.
 */
export function Banner({
  title,
  message,
  tone = "info",
  icon,
  actionLabel,
  onAction,
  onPress,
  onDismiss,
  dismissLabel,
  style,
}: BannerProps) {
  const { colors } = useTheme();
  const scale = colors.roles[tone];
  const press = usePressScale(0.98);
  const urgent = tone === "danger" || tone === "warning";

  const body = (pressed: boolean) => (
    <View
      style={[
        styles.box,
        { backgroundColor: pressed ? scale[4] : scale[3], borderColor: scale[6] },
        style,
      ]}
    >
      <View style={[styles.glyph, { backgroundColor: scale[9] }]}>
        <Icon name={icon ?? DEFAULT_ICON[tone]} size={18} color={colors.contrast[tone]} />
      </View>
      <View style={styles.body}>
        <Text weight="medium" style={{ color: scale[12] }}>
          {title}
        </Text>
        {message ? (
          <Text size="2" style={{ color: scale[11] }}>
            {message}
          </Text>
        ) : null}
        {actionLabel && onAction && !onPress ? (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            style={({ pressed: p }) => [styles.action, { opacity: p ? 0.55 : 1 }]}
          >
            <Text size="2" weight="semibold" style={{ color: scale[11] }}>
              {actionLabel}
            </Text>
            <Icon name="arrow-forward" size={14} color={scale[11]} />
          </Pressable>
        ) : null}
      </View>
      {onPress ? <Icon name="chevron-forward" size={18} color={scale[11]} style={styles.trailing} /> : null}
      {onDismiss && dismissLabel ? (
        <IconButton
          icon="close"
          size="2"
          color={tone}
          accessibilityLabel={dismissLabel}
          onPress={onDismiss}
          style={styles.dismiss}
        />
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        onPressIn={press.handlers.onPressIn}
        onPressOut={press.handlers.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={[title, message].filter(Boolean).join(". ")}
        // The close button is inside the row's single focus stop, so expose it
        // as a custom action (VoiceOver rotor / TalkBack actions menu).
        accessibilityActions={
          onDismiss && dismissLabel ? [{ name: "dismiss", label: dismissLabel }] : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "dismiss") onDismiss?.();
        }}
      >
        {({ pressed }) => <Animated.View style={press.style}>{body(pressed)}</Animated.View>}
      </Pressable>
    );
  }

  return (
    <View accessibilityRole={urgent ? "alert" : "summary"}>{body(false)}</View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACE["3"],
    padding: SPACE["4"],
    borderRadius: RADIUS.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  glyph: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, gap: SPACE["1"] },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["1"],
    alignSelf: "flex-start",
    minHeight: MIN_TOUCH_TARGET - 20,
    marginTop: SPACE["1"],
  },
  trailing: { alignSelf: "center" },
  dismiss: { marginTop: -SPACE["2"], marginRight: -SPACE["2"] },
});
