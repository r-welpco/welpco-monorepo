import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER, SPACE } from "../theme/tokens";

export interface ScreenProps {
  children: ReactNode;
  /** Scrollable content (default). Set false for fixed layouts. */
  scroll?: boolean;
  /** Vertically center the content, e.g. sign-in. */
  centered?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Page frame: safe areas, theme background, 16pt gutters (bible §8.2), and
 * keyboard avoidance so focused fields stay visible.
 */
export function Screen({ children, scroll = true, centered = false, contentStyle }: ScreenProps) {
  const { colors } = useTheme();
  const content = [styles.content, centered ? styles.centered : null, contentStyle];

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.grow, content]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.flex, content]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  content: { paddingHorizontal: PAGE_GUTTER, paddingVertical: SPACE["5"], gap: SPACE["4"] },
  centered: { justifyContent: "center" },
});
