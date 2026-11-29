import { useCallback } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import Constants from "expo-constants";
import { useQueryClient } from "@tanstack/react-query";
import {
  Avatar,
  Badge,
  Banner,
  Button,
  confirmAction,
  Heading,
  Icon,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  Screen,
  SPACE,
  Text,
  useToast,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useAvailability, usePayoutStatus, useWelperProfile, welperKeys } from "@/data/welper";
import { PAYOUT_TONE, payoutState } from "@/features/payout/status";
import { useRoleSwitch } from "@/features/role-switch/use-role-switch";
import { useLocale, useTranslations } from "@/i18n";
import { APP_VARIANT, WEB_URL } from "@/lib/config";
import { webUrl, WEB_PROFILE_TABS } from "./checklist";
import { useRefetchOnFocus } from "./hooks";
import { useOpenWebPath } from "./in-app-browser";

/**
 * Welper Account tab: who you are, your work settings (native), profile and
 * services (web dashboard in the in-app browser, W-D6), the switch to customer
 * mode (W-D2), then the same preferences and help as the customer tab.
 */
export function WelperAccountScreen() {
  const t = useTranslations("mobile.welperShell.account");
  const tAccount = useTranslations("mobile.account");
  const tNotifications = useTranslations("mobile.notifications");
  const tPayout = useTranslations("mobile.payout.state");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { account, signOut } = useAuth();
  const profile = useWelperProfile();
  const availability = useAvailability();
  const payout = usePayoutStatus();
  const roleSwitch = useRoleSwitch(t("switchFailed"));
  const openWebPath = useOpenWebPath();

  useRefetchOnFocus(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: welperKeys.availability });
      void queryClient.invalidateQueries({ queryKey: welperKeys.payoutStatus });
    }, [queryClient]),
  );

  const fullName = [profile.data?.firstName, profile.data?.lastName].filter(Boolean).join(" ").trim();
  const displayName = fullName || profile.data?.displayName || account?.email || "";
  const openDays = new Set((availability.data?.timeSlots ?? []).map((slot) => slot.dayOfWeek)).size;
  const state = payoutState(payout.data);

  async function openWeb(path: string) {
    try {
      await openWebPath(path);
    } catch {
      toast.show({ message: t("openFailed"), tone: "danger" });
    }
    void queryClient.invalidateQueries({ queryKey: welperKeys.profile });
    void queryClient.invalidateQueries({ queryKey: welperKeys.checklist });
  }

  async function handleSignOut() {
    const ok = await confirmAction({
      title: tAccount("signOutConfirmTitle"),
      message: tAccount("signOutConfirmMessage"),
      confirmLabel: tAccount("signOut"),
      cancelLabel: tAccount("cancel"),
      destructive: true,
    });
    if (ok) await signOut();
  }

  const external = <Icon name="open-outline" size={18} color="muted" />;
  const webRow = (icon: "camera-outline" | "pricetags-outline" | "map-outline" | "shield-checkmark-outline", title: string, path: string) => (
    <ListItem
      icon={icon}
      title={title}
      trailing={external}
      chevron={false}
      accessibilityHint={t("opensWebHint")}
      onPress={() => void openWeb(path)}
    />
  );

  return (
    <Screen>
      <View style={styles.header}>
        <Avatar
          name={displayName}
          uri={profile.data?.photoUrl}
          size="5"
          verified={account?.emailVerified}
          verifiedLabel={tAccount("verified")}
        />
        <View style={styles.headerText}>
          <Heading size="6" numberOfLines={2}>
            {displayName}
          </Heading>
          {displayName !== account?.email && account?.email ? (
            <Text size="2" color="muted" numberOfLines={1}>
              {account.email}
            </Text>
          ) : null}
        </View>
      </View>

      {account && !account.emailVerified ? (
        <Banner
          tone="warning"
          icon="mail-unread-outline"
          title={tAccount("verifyTitle")}
          message={t("verifyMessage")}
          actionLabel={tAccount("verifyAction")}
          onAction={() => router.push("/verify-email")}
        />
      ) : null}

      <ListSection header={t("workHeader")} separatorInset={LIST_ICON_INSET}>
        <ListItem
          icon="calendar-outline"
          title={t("availability")}
          subtitle={availability.data !== undefined ? t("availabilitySummary", { count: openDays }) : undefined}
          onPress={() => router.push("/account/availability" as Href)}
        />
        <ListItem
          icon="wallet-outline"
          title={t("payouts")}
          trailing={
            payout.data ? (
              <Badge size="1" tone={PAYOUT_TONE[state]}>
                {tPayout(`${state}.label`)}
              </Badge>
            ) : undefined
          }
          onPress={() => router.push("/account/payout" as Href)}
        />
      </ListSection>

      <ListSection header={t("profileHeader")} footer={t("profileFooter")} separatorInset={LIST_ICON_INSET}>
        {webRow("camera-outline", t("photoAndBio"), WEB_PROFILE_TABS.profile)}
        {webRow("pricetags-outline", t("offerings"), WEB_PROFILE_TABS.offerings)}
        {webRow("map-outline", t("serviceArea"), WEB_PROFILE_TABS.serviceArea)}
        {webRow("shield-checkmark-outline", t("backgroundCheck"), WEB_PROFILE_TABS.backgroundCheck)}
      </ListSection>

      {roleSwitch.canSwitchMode ? (
        <ListSection header={t("modeHeader")} separatorInset={LIST_ICON_INSET}>
          <ListItem
            icon="swap-horizontal-outline"
            title={t("switchToCustomer")}
            subtitle={t("switchToCustomerSubtitle")}
            onPress={() => void roleSwitch.switchTo("customer")}
            disabled={roleSwitch.switching}
          />
        </ListSection>
      ) : null}

      <ListSection
        header={tAccount("preferencesHeader")}
        footer={tAccount("languageFooter")}
        separatorInset={LIST_ICON_INSET}
      >
        <ListItem
          icon="notifications-outline"
          title={tNotifications("accountRow")}
          onPress={() => router.push("/account/notifications" as Href)}
        />
        <ListItem
          icon="language-outline"
          title={tAccount("language")}
          value={locale === "fr" ? "Français" : "English"}
          onPress={() => void Linking.openSettings()}
          accessibilityHint={tAccount("languageHint")}
        />
      </ListSection>

      <ListSection header={tAccount("supportHeader")} separatorInset={LIST_ICON_INSET}>
        <ListItem
          icon="help-circle-outline"
          title={tAccount("help")}
          onPress={() => void Linking.openURL(webUrl(WEB_URL, "/faq", locale))}
        />
        <ListItem
          icon="document-text-outline"
          title={tAccount("terms")}
          onPress={() => void Linking.openURL(webUrl(WEB_URL, "/legal/terms", locale))}
        />
        <ListItem
          icon="shield-checkmark-outline"
          title={tAccount("privacy")}
          onPress={() => void Linking.openURL(webUrl(WEB_URL, "/legal/privacy", locale))}
        />
        <ListItem
          icon="close-circle-outline"
          title={tAccount("cancellationPolicy")}
          onPress={() => void Linking.openURL(webUrl(WEB_URL, "/legal/cancellation", locale))}
        />
      </ListSection>

      <Button variant="soft" color="danger" onPress={handleSignOut}>
        {tAccount("signOut")}
      </Button>

      <Text size="1" color="muted" align="center" style={styles.meta}>
        {tAccount("version", { version: Constants.expoConfig?.version ?? "" })}
        {APP_VARIANT !== "production" ? ` · ${APP_VARIANT}` : ""}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: SPACE["4"], paddingTop: SPACE["4"] },
  headerText: { flex: 1, gap: SPACE["1"] },
  meta: { marginTop: SPACE["2"] },
});
