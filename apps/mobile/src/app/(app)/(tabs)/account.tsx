import { Linking, StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import Constants from "expo-constants";
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  confirmAction,
  Heading,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  Screen,
  SPACE,
  Text,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useBookingsInfinite } from "@/data/bookings";
import { hasCompleteAddress, useCustomerProfile } from "@/data/profile";
import { useRoleSwitch } from "@/features/role-switch/use-role-switch";
import { useLocale, useTranslations } from "@/i18n";
import { APP_VARIANT, WEB_URL } from "@/lib/config";
import { usePaymentMethods } from "@/payments/use-payments";

/** Account tab: who you are, what's on file for bookings, and app settings. */
export default function AccountScreen() {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 320;
  const t = useTranslations("mobile.account");
  const help = useTranslations("dashboard.customerSupport");
  const tSafety = useTranslations("mobile.safety");
  const subscription = useTranslations("mobile.bookings.subscription");
  const tNotifications = useTranslations("mobile.notifications");
  const locale = useLocale();
  const router = useRouter();
  const { account, signOut } = useAuth();
  const roleSwitch = useRoleSwitch(t("switchFailed"));
  const profile = useCustomerProfile();
  const cards = usePaymentMethods();
  // Already loaded by the Bookings tab and the home screen; the first page carries the total.
  const bookingCount = useBookingsInfinite().data?.pages[0]?.total;

  const fullName = [profile.data?.firstName, profile.data?.lastName].filter(Boolean).join(" ").trim();
  const displayName = fullName || account?.email || "";
  const address = profile.data?.address;
  const profileState = profile.isLoading ? help("loading") : profile.isError ? help("unavailable") : null;
  const addressLine = hasCompleteAddress(address)
    ? `${address?.streetAddress}, ${address?.city}`
    : t("addressMissing");
  const defaultCard = cards.data?.find((c) => c.isDefault) ?? cards.data?.[0];
  const cardLine = cards.isLoading ? help("loading") : cards.isError ? help("unavailable") : defaultCard
    ? t("cardSummary", { brand: capitalize(defaultCard.brand ?? ""), last4: defaultCard.last4 ?? "" })
    : t("cardMissing");

  const legalUrl = (page: "terms" | "privacy" | "cancellation") =>
    `${WEB_URL}${locale === "fr" ? "/fr" : ""}/legal/${page}`;


  async function handleSignOut() {
    const ok = await confirmAction({
      title: t("signOutConfirmTitle"),
      message: t("signOutConfirmMessage"),
      confirmLabel: t("signOut"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (ok) await signOut();
  }

  return (
    <Screen>
      <Card tone="accent" size="4" style={styles.header}>
        <Avatar name={displayName} size="5" verified={account?.emailVerified} verifiedLabel={t("verified")} />
        <View style={[styles.headerText, stacked && styles.fullWidth]}>
          <Heading size="6" color="onAccent">
            {displayName}
          </Heading>
          {fullName && account?.email ? (
            <Text size={stacked ? "1" : "2"} color="onAccent">
              {account.email}
            </Text>
          ) : null}
          <View style={styles.headerMeta}>
            <Badge tone="primary" size="1">
              {t("customerRole")}
            </Badge>
            {typeof bookingCount === "number" && bookingCount > 0 ? (
              <Text size="2" color="onAccent">
                {t("bookingCount", { count: bookingCount })}
              </Text>
            ) : null}
          </View>
        </View>
      </Card>

      {account && !account.emailVerified ? (
        <Banner
          tone="warning"
          icon="mail-unread-outline"
          title={t("verifyTitle")}
          message={t("verifyMessage")}
          actionLabel={t("verifyAction")}
          onAction={() => router.push("/verify-email")}
        />
      ) : null}

      <ListSection header={t("detailsHeader")} separatorInset={LIST_ICON_INSET}>
        <ListItem
          icon="person-outline"
          title={t("personalInfo")}
          subtitle={profileState ?? (fullName || t("nameMissing"))}
          onPress={() => router.push("/account/profile")}
        />
        <ListItem
          icon="home-outline"
          title={t("homeAddress")}
          subtitle={profileState ?? addressLine}
          subtitleLines={0}
          onPress={() => router.push("/account/address")}
        />
        <ListItem
          icon="card-outline"
          title={t("paymentMethods")}
          subtitle={cardLine}
          onPress={() => router.push("/account/payment-methods")}
        />
      </ListSection>

      <ListSection>
        <ListItem
          icon="chatbubbles-outline"
          title={help("title")}
          subtitle={help("intro")}
          subtitleLines={0}
          onPress={() => router.push("/account/support")}
        />
      </ListSection>

      {roleSwitch.canSwitchMode ? (
        <ListSection header={t("welperModeHeader")} separatorInset={LIST_ICON_INSET}>
          <ListItem
            icon="briefcase-outline"
            title={t("switchToWelper")}
            subtitle={t("switchToWelperSubtitle")}
            onPress={() => void roleSwitch.switchTo("welper")}
            disabled={roleSwitch.switching}
          />
        </ListSection>
      ) : null}

      <ListSection header={t("preferencesHeader")} footer={t("languageFooter")} separatorInset={LIST_ICON_INSET}>
        <ListItem
          icon="notifications-outline"
          title={tNotifications("accountRow")}
          onPress={() => router.push("/account/notifications" as Href)}
        />
        <ListItem
          icon="calendar-outline"
          title={subscription("title")}
          onPress={() => router.push("/account/calendar" as Href)}
        />
        <ListItem
          icon="language-outline"
          title={t("language")}
          value={locale === "fr" ? "Français" : "English"}
          onPress={() => void Linking.openSettings()}
          accessibilityHint={t("languageHint")}
        />
      </ListSection>

      <ListSection header={help("legal")} separatorInset={LIST_ICON_INSET}>
        <ListItem icon="document-text-outline" title={t("terms")} onPress={() => void Linking.openURL(legalUrl("terms"))} />
        <ListItem
          icon="shield-checkmark-outline"
          title={t("privacy")}
          onPress={() => void Linking.openURL(legalUrl("privacy"))}
        />
        <ListItem
          icon="close-circle-outline"
          title={t("cancellationPolicy")}
          onPress={() => void Linking.openURL(legalUrl("cancellation"))}
        />
      </ListSection>

      <ListSection>
        <ListItem icon="ban-outline" title={tSafety("listTitle")} onPress={() => router.push("/account/blocked" as Href)} />
        <ListItem icon="trash-outline" title={t("deleteAccount")} onPress={() => router.push("/account/delete" as Href)} />
      </ListSection>

      <Button variant="soft" color="danger" onPress={handleSignOut}>
        {t("signOut")}
      </Button>

      <Text size="1" color="muted" align="center" style={styles.meta}>
        {t("version", { version: Constants.expoConfig?.version ?? "" })}
        {APP_VARIANT !== "production" ? ` · ${APP_VARIANT}` : ""}
      </Text>
    </Screen>
  );
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["4"], marginTop: SPACE["2"] },
  headerText: { flexGrow: 1, flexBasis: 176, gap: SPACE["2"] },
  fullWidth: { flexBasis: "100%" },
  headerMeta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"], marginTop: SPACE["1"] },
  meta: { marginTop: SPACE["2"] },
});
