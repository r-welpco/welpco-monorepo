import { NativeTabs } from "expo-router/native-tabs";
import { useTheme } from "@welpco/ui-native";
import { useUnreadChatCount } from "@/data/chat";
import { useTranslations } from "@/i18n";

/**
 * The customer's destinations, in the platform's own tab bar
 * (UITabBarController on iOS, Material bottom navigation on Android).
 * Messages joined in Phase 4 (P-D5), badged with unread conversations.
 */
export default function CustomerTabsLayout() {
  const t = useTranslations("mobile.shell.tabs");
  const tChat = useTranslations("mobile.chat");
  const { colors } = useTheme();
  const unread = useUnreadChatCount();
  return (
    <NativeTabs
      tintColor={colors.roles.primary[11]}
      indicatorColor={colors.roles.primary[3]}
      iconColor={{ default: colors.textMuted, selected: colors.roles.primary[11] }}
      labelStyle={{ default: { color: colors.textMuted }, selected: { color: colors.roles.primary[11], fontWeight: "600" } }}
    >
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Icon sf={{ default: "magnifyingglass", selected: "magnifyingglass" }} md="search" />
        <NativeTabs.Trigger.Label>{t("explore")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="bookings">
        <NativeTabs.Trigger.Icon sf={{ default: "calendar", selected: "calendar" }} md="event" />
        <NativeTabs.Trigger.Label>{t("bookings")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="messages">
        <NativeTabs.Trigger.Icon sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }} md="chat" />
        <NativeTabs.Trigger.Label>{tChat("tab")}</NativeTabs.Trigger.Label>
        {unread > 0 ? <NativeTabs.Trigger.Badge>{unread > 99 ? "99+" : String(unread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="account_circle" />
        <NativeTabs.Trigger.Label>{t("account")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
