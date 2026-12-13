import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, RADIUS, SPACE } from "../theme/tokens";
import { Icon, type IconName } from "./icon";
import { useReducedMotion } from "./internal";
import { Text } from "./text";

export type ButtonVariant = "solid" | "soft" | "outline" | "ghost";

export interface ButtonProps extends Omit<PressableProps, "children" | "style"> {
  /** Verb describing the action, sentence case, no trailing period. */
  children: string;
  variant?: ButtonVariant;
  color?: SemanticRole;
  /** "3" (48pt, default) for primary actions; "2" (40pt + hit slop) for secondary ones. */
  size?: "2" | "3";
  /** Disables the button and swaps the label for a spinner, keeping its size. */
  loading?: boolean;
  /** Optional leading icon. */
  icon?: IconName;
  /** For a button on a brand `Card`: solid turns cream, outline turns light. */
  onBrand?: boolean;
  style?: StyleProp<ViewStyle>;
}

const HEIGHT = { "2": 40, "3": 48 } as const;

export function Button({
  children,
  variant = "solid",
  color = "primary",
  size = "3",
  loading = false,
  icon,
  onBrand = false,
  disabled,
  style,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const scale = colors.roles[color];
  const neutral = colors.roles.neutral;
  const inactive = disabled || loading;
  const height = HEIGHT[size];
  const slop = Math.max(0, (MIN_TOUCH_TARGET - height) / 2);

  const palette = {
    solid: { bg: scale[9], pressed: scale[10], fg: colors.contrast[color], border: "transparent" },
    soft: { bg: scale[3], pressed: scale[4], fg: scale[11], border: "transparent" },
    // Outline sits on the warm page ground, so it carries the card surface.
    outline: {
      bg: colors.surface,
      pressed: scale[2],
      fg: color === "neutral" ? colors.text : scale[11],
      border: scale[7],
    },
    ghost: { bg: "transparent", pressed: scale[3], fg: scale[11], border: "transparent" },
  }[variant];
  if (onBrand) {
    if (variant === "solid") {
      Object.assign(palette, { bg: colors.accentSurface, pressed: colors.accentSurface, fg: colors.onAccentSurface });
    } else {
      Object.assign(palette, {
        bg: "transparent",
        pressed: "rgba(255, 255, 255, 0.12)",
        fg: colors.onBrandSurface,
        border: variant === "outline" ? "rgba(255, 255, 255, 0.4)" : "transparent",
      });
    }
  }

  // Loading keeps the variant's colors (it's in progress, not unavailable).
  const showDisabled = disabled && !loading;
  const fg = showDisabled ? neutral[10] : palette.fg;

  return (
    <Pressable
      {...rest}
      disabled={inactive}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? children}
      accessibilityState={{ disabled: !!inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        pressed && !inactive && !reduced ? styles.pressed : null,
        {
          minHeight: height,
          backgroundColor: showDisabled
            ? variant === "solid" || variant === "soft"
              ? neutral[3]
              : "transparent"
            : pressed
              ? palette.pressed
              : palette.bg,
          borderColor: showDisabled && variant === "outline" ? neutral[6] : palette.border,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === "3" ? 20 : 18} color={fg} /> : null}
          <Text size={size === "3" ? "3" : "2"} weight="semibold" align="center" style={{ color: fg, flexShrink: 1 }}>
            {children}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.985 }] },
  base: {
    borderRadius: RADIUS.medium,
    borderWidth: 1,
    paddingHorizontal: SPACE["4"],
    paddingVertical: SPACE["1"],
    flexDirection: "row",
    gap: SPACE["2"],
    alignItems: "center",
    justifyContent: "center",
  },
});
