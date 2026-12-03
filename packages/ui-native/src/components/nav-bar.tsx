import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { MIN_TOUCH_TARGET, SPACE } from "../theme/tokens";
import { IconButton } from "./icon";
import { Text } from "./text";

export interface NavBarProps {
  /** Short screen name beside the back button. Omit when the page has its own large title. */
  title?: string;
  onBack?: () => void;
  /** Spoken name of the back button. */
  backLabel: string;
  /** "close" for modal tasks. */
  kind?: "back" | "close";
  /** Right-aligned content, e.g. a `Badge` or an `IconButton`. */
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Top row of a pushed screen: round back button, optional title, trailing slot. */
export function NavBar({ title, onBack, backLabel, kind = "back", trailing, style }: NavBarProps) {
  const icon = kind === "close" ? "close" : Platform.OS === "ios" ? "chevron-back" : "arrow-back";
  return (
    <View style={[styles.bar, style]}>
      {onBack ? <IconButton icon={icon} variant="surface" accessibilityLabel={backLabel} onPress={onBack} /> : null}
      <View style={styles.title}>
        {title ? (
          <Text size="4" weight="semibold" numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] + 2, minHeight: MIN_TOUCH_TARGET },
  title: { flex: 1 },
});
