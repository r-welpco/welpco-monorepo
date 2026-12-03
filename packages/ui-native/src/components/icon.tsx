import Ionicons from "@expo/vector-icons/Ionicons";
import { Animated, Pressable, StyleSheet, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, RADIUS } from "../theme/tokens";
import { resolveForeground, usePressScale } from "./internal";
import type { TextColor } from "./text";

/** Any Ionicons glyph name (https://icons.expo.fyi, filter "Ionicons"). */
export type IconName = keyof typeof Ionicons.glyphMap;

/** A text color ("default" | "muted" | role) or a raw color string. */
export type IconColor = TextColor | (string & {});

export interface IconProps {
  name: IconName;
  /** Points. Bible §13.2: 16 inline with labels, 20 in buttons, 24/32 for feature icons. */
  size?: number;
  color?: IconColor;
  /**
   * Icons are decorative by default (hidden from screen readers, bible §13.3).
   * Pass a label only when the icon carries meaning that no nearby text does.
   */
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
}

export function Icon({ name, size = 20, color = "default", accessibilityLabel, style }: IconProps) {
  const { colors } = useTheme();
  const decorative = !accessibilityLabel;
  return (
    <Ionicons
      name={name}
      size={size}
      color={resolveForeground(colors, color)}
      style={style}
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : "image"}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}
      // Glyphs are fonts; they keep their token size so round buttons and
      // tiles don't overflow. Text around them still follows Dynamic Type.
      allowFontScaling={false}
    />
  );
}

export type IconButtonVariant = "ghost" | "soft" | "solid" | "overlay" | "surface";

export interface IconButtonProps extends Omit<PressableProps, "children" | "style"> {
  icon: IconName;
  /** Required: icon-only buttons need a spoken name (bible §13.3, §25.3). */
  accessibilityLabel: string;
  /**
   * - ghost (default): no fill until pressed, for toolbars and headers.
   * - soft: tinted round fill.
   * - solid: role step 9 fill, for the single primary icon action.
   * - overlay: dark scrim, for buttons on top of photos.
   * - surface: white disc with a hairline border, for back and close buttons.
   */
  variant?: IconButtonVariant;
  color?: SemanticRole;
  /**
   * "1" = 28pt circle (on photos/chips), "2" = 36pt, "3" = 44pt (default).
   * Smaller sizes get hit slop up to 44pt (bible §9.5).
   */
  size?: "1" | "2" | "3";
  style?: StyleProp<ViewStyle>;
}

const DIAMETER = { "1": 28, "2": 36, "3": MIN_TOUCH_TARGET } as const;
const GLYPH = { "1": 16, "2": 18, "3": 20 } as const;

/** Round icon-only button with press scale. */
export function IconButton({
  icon,
  accessibilityLabel,
  variant = "ghost",
  color = "neutral",
  size = "3",
  disabled,
  style,
  onPressIn,
  onPressOut,
  ...rest
}: IconButtonProps) {
  const { colors } = useTheme();
  const scale = colors.roles[color];
  const press = usePressScale(0.9);
  const diameter = DIAMETER[size];
  const slop = Math.max(0, (MIN_TOUCH_TARGET - diameter) / 2);

  const palette = {
    ghost: { bg: "transparent", pressed: scale[4], fg: color === "neutral" ? colors.text : scale[11] },
    soft: { bg: scale[3], pressed: scale[5], fg: scale[11] },
    solid: { bg: scale[9], pressed: scale[10], fg: colors.contrast[color] },
    overlay: { bg: "rgba(0, 0, 0, 0.55)", pressed: "rgba(0, 0, 0, 0.7)", fg: "#ffffff" },
    surface: { bg: colors.surface, pressed: colors.roles.neutral[3], fg: colors.roles.primary[11] },
  }[variant];

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      onPressIn={(e) => {
        press.handlers.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        press.handlers.onPressOut();
        onPressOut?.(e);
      }}
      style={style}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.circle,
            {
              width: diameter,
              height: diameter,
              backgroundColor: pressed ? palette.pressed : palette.bg,
              opacity: disabled ? 0.4 : 1,
              borderWidth: variant === "surface" ? 1 : 0,
              borderColor: colors.border,
            },
            press.style,
          ]}
        >
          <Icon name={icon} size={GLYPH[size]} color={palette.fg} />
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
