import { NativeTabs } from "expo-router/native-tabs";
import { useTheme } from "@welpco/ui-native";
import { useUnreadChatCount } from "@/data/chat";
import { usePendingRequests } from "@/data/jobs";
import { useTranslations } from "@/i18n";

/** The Welper's destinations in the platform tab bar (Phase 3, W-D1). */
export default function WelperTabsLayout() {
  const t = useTranslations("mobile.welperShell.tabs");
  const { colors } = useTheme();
  // New requests badge the tab; polled so it updates while the Welper is elsewhere.
  const pending = usePendingRequests({ poll: true }).data?.total ?? 0;
  const tChat = useTranslations("mobile.chat");
  const unread = useUnreadChatCount();
  return (
    <NativeTabs
      tintColor={colors.roles.primary[11]}
      indicatorColor={colors.roles.primary[3]}
      iconColor={{ default: colors.textMuted, selected: colors.roles.primary[11] }}
      labelStyle={{ default: { color: colors.textMuted }, selected: { color: colors.roles.primary[11], fontWeight: "600" } }}
    >
      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Icon sf={{ default: "sun.max", selected: "sun.max.fill" }} md="today" />
        <NativeTabs.Trigger.Label>{t("today")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="requests">
        <NativeTabs.Trigger.Icon sf={{ default: "tray", selected: "tray.fill" }} md="inbox" />
        <NativeTabs.Trigger.Label>{t("requests")}</NativeTabs.Trigger.Label>
        {/* `hidden` isn't honoured on iOS, so render the badge only when there's something to count. */}
        {pending > 0 ? <NativeTabs.Trigger.Badge>{pending > 99 ? "99+" : String(pending)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="jobs">
        <NativeTabs.Trigger.Icon sf={{ default: "briefcase", selected: "briefcase.fill" }} md="work" />
        <NativeTabs.Trigger.Label>{t("jobs")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="welper-messages">
        <NativeTabs.Trigger.Icon sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }} md="chat" />
        <NativeTabs.Trigger.Label>{tChat("tab")}</NativeTabs.Trigger.Label>
        {unread > 0 ? <NativeTabs.Trigger.Badge>{unread > 99 ? "99+" : String(unread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="welper-account">
        <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="account_circle" />
        <NativeTabs.Trigger.Label>{t("account")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
