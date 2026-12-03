import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER, SPACE } from "../theme/tokens";

export interface HeroHeaderProps {
  children: ReactNode;
  /** accent (cream, default) or brand (solid green). */
  tone?: "accent" | "brand";
  style?: StyleProp<ViewStyle>;
}

/**
 * Full-bleed coloured block at the top of a screen, with a rounded bottom
 * edge. Pass it to `Screen`'s `hero` prop: it runs under the status bar and
 * pads for it.
 */
export function HeroHeader({ children, tone = "accent", style }: HeroHeaderProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.hero,
        {
          backgroundColor: tone === "brand" ? colors.brandSurface : colors.accentSurface,
          paddingTop: insets.top + SPACE["3"],
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: PAGE_GUTTER,
    paddingBottom: SPACE["5"],
    gap: SPACE["4"],
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
});
