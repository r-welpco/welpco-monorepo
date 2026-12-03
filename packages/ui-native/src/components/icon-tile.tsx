import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { RADIUS } from "../theme/tokens";
import { Icon, type IconName } from "./icon";

export interface IconTileProps {
  icon: IconName;
  /** Side length in points (default 44). */
  size?: number;
  /**
   * - tint (default): soft brand tile with a green glyph.
   * - brand: solid brand tile.
   * - surface: white tile, for use on a cream or tinted block.
   * - neutral: grey tile for inactive items.
   */
  tone?: "tint" | "brand" | "surface" | "neutral";
  /** Round instead of rounded-square. */
  round?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Decorative icon tile that leads a row or a card. */
export function IconTile({ icon, size = 44, tone = "tint", round = false, style }: IconTileProps) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const palette = {
    tint: { bg: primary[3], fg: primary[11] },
    brand: { bg: colors.brandSurface, fg: colors.onBrandSurface },
    surface: { bg: colors.surface, fg: primary[11] },
    neutral: { bg: colors.roles.neutral[3], fg: colors.textMuted },
  }[tone];
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, backgroundColor: palette.bg, borderRadius: round ? RADIUS.full : Math.round(size * 0.28) },
        style,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.46)} color={palette.fg} />
    </View>
  );
}

const styles = StyleSheet.create({ tile: { alignItems: "center", justifyContent: "center" } });
