import type { ReactElement, ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER, SPACE } from "../theme/tokens";

export interface ScreenProps {
  children: ReactNode;
  /** Scrollable content (default). Set false for fixed layouts and FlatList screens. */
  scroll?: boolean;
  /** Vertically center the content, e.g. sign-in. */
  centered?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * Pinned above the scrolling content (with gutters), e.g. a SegmentedControl
   * or SearchField that should stay visible while the list scrolls.
   */
  header?: ReactNode;
  /**
   * Full-bleed block scrolled with the content and drawn under the status
   * bar, e.g. a `HeroHeader`. Screen stops padding the top safe area.
   */
  hero?: ReactNode;
  /**
   * Pinned below the content, e.g. a `BottomBar`. The footer owns the bottom
   * safe area, so Screen stops padding it.
   */
  footer?: ReactNode;
  /** Pull-to-refresh for the built-in ScrollView (`scroll` screens only). */
  refreshControl?: ReactElement<RefreshControlProps>;
  /**
   * Safe-area edges to pad. Default: all, minus "bottom" when there's a footer.
   * Drop "top" under a native header that already handles it.
   */
  edges?: readonly Edge[];
}

const ALL_EDGES: readonly Edge[] = ["top", "right", "bottom", "left"];
const NO_BOTTOM: readonly Edge[] = ["top", "right", "left"];

/**
 * Page frame: safe areas, theme background, 16pt gutters (bible §8.2), and
 * keyboard avoidance so focused fields (and the footer) stay visible.
 */
export function Screen({
  children,
  scroll = true,
  centered = false,
  contentStyle,
  header,
  hero,
  footer,
  refreshControl,
  edges,
}: ScreenProps) {
  const { colors } = useTheme();
  const content = [styles.content, centered ? styles.centered : null, contentStyle];
  const base = edges ?? (footer ? NO_BOTTOM : ALL_EDGES);
  const resolvedEdges = hero ? base.filter((edge) => edge !== "top") : base;

  return (
    <SafeAreaView edges={resolvedEdges} style={[styles.flex, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {header ? <View style={styles.header}>{header}</View> : null}
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={hero ? styles.grow : [styles.grow, content]}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
          >
            {hero ? (
              <>
                {hero}
                <View style={[styles.grow, content]}>{children}</View>
              </>
            ) : (
              children
            )}
          </ScrollView>
        ) : (
          <>
            {hero}
            <View style={[styles.flex, content]}>{children}</View>
          </>
        )}
        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  content: { paddingHorizontal: PAGE_GUTTER, paddingVertical: SPACE["5"], gap: SPACE["4"] },
  centered: { justifyContent: "center" },
  header: { paddingHorizontal: PAGE_GUTTER, paddingTop: SPACE["3"], paddingBottom: SPACE["2"], gap: SPACE["3"] },
});
