import { NativeTabs } from "expo-router/native-tabs";
import { useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

/**
 * The customer's three destinations, in the platform's own tab bar
 * (UITabBarController on iOS, Material bottom navigation on Android).
 */
export default function CustomerTabsLayout() {
  const t = useTranslations("mobile.shell.tabs");
  const { colors } = useTheme();
  return (
    <NativeTabs tintColor={colors.roles.primary[11]}>
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Icon sf={{ default: "magnifyingglass", selected: "magnifyingglass" }} md="search" />
        <NativeTabs.Trigger.Label>{t("explore")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="bookings">
        <NativeTabs.Trigger.Icon sf={{ default: "calendar", selected: "calendar" }} md="event" />
        <NativeTabs.Trigger.Label>{t("bookings")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="account_circle" />
        <NativeTabs.Trigger.Label>{t("account")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
