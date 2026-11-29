import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, RADIUS, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { useOnline } from "./use-online";

/**
 * A small "You're offline" pill over every screen while there is no
 * connection, so a lost connection never just looks like a slow screen. It
 * floats, so nothing underneath moves, and taps pass through it.
 */
export function OfflineNotice() {
  const online = useOnline();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const t = useTranslations("mobile.shell.common");
  if (online) return null;

  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + SPACE[1] }]}>
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.pill, { backgroundColor: colors.roles.neutral[12] }]}
      >
        <Icon name="cloud-offline-outline" size={16} color={colors.roles.neutral[1]} />
        <Text size="2" weight="medium" style={{ color: colors.roles.neutral[1] }}>
          {t("offlineShort")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 10 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE[2],
    paddingHorizontal: SPACE[3],
    paddingVertical: SPACE[1],
    borderRadius: RADIUS.full,
  },
});
