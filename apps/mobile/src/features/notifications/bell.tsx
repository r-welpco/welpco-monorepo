import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { IconButton, useTheme } from "@welpco/ui-native";
import { useUnreadNotificationCount } from "@/data/notifications";
import { useTranslations } from "@/i18n";

/** Bell for a top bar: opens the notifications list, with a dot while something is unread. */
export function NotificationBell() {
  const t = useTranslations("mobile.notifications.inbox");
  const router = useRouter();
  const { colors } = useTheme();
  const unread = useUnreadNotificationCount();
  return (
    <View>
      <IconButton
        icon="notifications-outline"
        variant="surface"
        accessibilityLabel={unread > 0 ? t("bellUnread", { count: unread }) : t("bell")}
        onPress={() => router.push("/notifications")}
      />
      {unread > 0 ? (
        <View
          pointerEvents="none"
          style={[styles.dot, { backgroundColor: colors.roles.danger[9], borderColor: colors.background }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { position: "absolute", top: 8, right: 8, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
