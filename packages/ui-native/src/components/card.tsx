import { StyleSheet, View, type ViewProps } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { CARD_PADDING, CARD_SHADOW, RADIUS, SPACE } from "../theme/tokens";

export interface CardProps extends ViewProps {
  /** "3" (16pt padding) for list rows — the default; "4" (20pt) for hero/summary cards. */
  size?: "3" | "4";
  /**
   * - surface (default): white card with a hairline border.
   * - brand: the screen's one featured block, solid brand green. Put
   *   `color="onBrand"` / `"onBrandMuted"` text on it.
   * - accent: warm cream highlight. Use `color="onAccent"` for its title.
   * - tint: soft brand tint, for a gentle prompt.
   */
  tone?: "surface" | "brand" | "accent" | "tint";
}

/** Elevation level 1: surface + 1px border, very subtle shadow in light mode. */
export function Card({ size = "3", tone = "surface", style, children, ...rest }: CardProps) {
  const { colors, scheme } = useTheme();
  const primary = colors.roles.primary;
  const palette = {
    surface: { bg: colors.surface, border: colors.border },
    brand: { bg: colors.brandSurface, border: colors.brandSurface },
    accent: { bg: colors.accentSurface, border: colors.accentSurface },
    tint: { bg: primary[3], border: primary[5] },
  }[tone];
  return (
    <View
      {...rest}
      style={[
        styles.card,
        {
          padding: size === "4" ? CARD_PADDING : SPACE["4"],
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        tone === "brand" ? styles.brand : null,
        scheme === "light" && tone === "surface" ? styles.raised : null,
        style,
      ]}
    >
      {tone === "brand" ? (
        <View pointerEvents="none" style={styles.ring}>
          <View style={[styles.ring, styles.innerRing]} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.large,
    borderWidth: 1,
    gap: SPACE["3"],
  },
  brand: { overflow: "hidden" },
  // The decorative ring from the brand artwork, bleeding off the top corner.
  ring: {
    position: "absolute",
    width: 220,
    height: 220,
    right: -90,
    top: -90,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
  },
  innerRing: { width: 188, height: 188, right: 15, top: 15, opacity: 0.6 },
  raised: {
    boxShadow: CARD_SHADOW,
  },
});
