import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, Share, ScrollView, Linking, StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import Constants from "expo-constants";
import { useQueryClient } from "@tanstack/react-query";
import {
  Avatar,
  Badge,
  type BadgeTone,
  Banner,
  Card,
  Button,
  confirmAction,
  Heading,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  Screen,
  Sheet,
  SPACE,
  Text,
} from "@welpco/ui-native";
import QRCode from "qrcode";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import { publicWelperDisplayName } from "@welpco/domain";
import { usePublicWelper } from "@/data/discovery";
import { useAuth } from "@/auth/auth-context";
import { useAvailability, usePayoutStatus, useWelperProfile, welperKeys } from "@/data/welper";
import { useWelperSetup, WelperSetupCard } from "./setup-card";
import { HandleEditor } from "./handle-editor";
import { ProfileViewsSheet } from "./profile-views-sheet";
import { setupKeys, useBackgroundCheck, useMyOfferings } from "@/data/welper-setup";
import { PAYOUT_TONE, payoutState } from "@/features/payout/status";
import { backgroundCheckStep, type BackgroundCheckStep } from "@/features/welper-setup/forms";
import { useRoleSwitch } from "@/features/role-switch/use-role-switch";
import { useLocale, useTranslations } from "@/i18n";
import { APP_VARIANT, WEB_URL } from "@/lib/config";
import { webUrl } from "./checklist";
import { useRefetchOnFocus } from "./hooks";

const CHECK_TONE: Record<BackgroundCheckStep, BadgeTone> = {
  notRequired: "neutral",
  unpaid: "warning",
  continue: "warning",
  emailSent: "warning",
  inviteProblem: "danger",
  inProgress: "info",
  passed: "success",
  failed: "danger",
  expired: "warning",
};

/**
 * Welper Account tab: who you are, your work settings (native), profile and
 * services (web dashboard in the in-app browser, W-D6), the switch to customer
 * mode (W-D2), then the same preferences and help as the customer tab.
 */
export function WelperAccountScreen() {
  const t = useTranslations("mobile.welperShell.account");
  const tAccount = useTranslations("mobile.account");
  const tSafety = useTranslations("mobile.safety");
  const help = useTranslations("dashboard.customerSupport");
  const subscription = useTranslations("mobile.bookings.subscription");
  const tNotifications = useTranslations("mobile.notifications");
  const tPayout = useTranslations("mobile.payout.state");
  const tEarnings = useTranslations("mobile.payout.earnings");
  const locale = useLocale();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 320;
  const detail = (value?: string) => stacked ? { subtitle: value, subtitleLines: 0 } : { value };
  const queryClient = useQueryClient();
  const { account, signOut } = useAuth();
  const profile = useWelperProfile();
  const availability = useAvailability();
  const payout = usePayoutStatus();
  const roleSwitch = useRoleSwitch(t("switchFailed"));
  const tCheck = useTranslations("mobile.setup.check.state");
  const offerings = useMyOfferings();
  const check = useBackgroundCheck();
  const checkStep = check.data ? backgroundCheckStep(check.data) : null;
  const areaCity = profile.data?.serviceArea?.centerAddress?.city?.trim();
  const areaRadius = profile.data?.serviceArea?.radiusKm;
  const areaSummary =
    areaCity && typeof areaRadius === "number" && areaRadius > 0
      ? t("rowArea", { city: areaCity, radius: areaRadius })
      : areaCity;

  useRefetchOnFocus(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: welperKeys.availability });
      void queryClient.invalidateQueries({ queryKey: welperKeys.payoutStatus });
      void queryClient.invalidateQueries({ queryKey: welperKeys.profile });
      void queryClient.invalidateQueries({ queryKey: setupKeys.offerings });
      void queryClient.invalidateQueries({ queryKey: setupKeys.backgroundCheck });
    }, [queryClient]),
  );

  const setup = useWelperSetup();
  const [sharing, setSharing] = useState<"share" | "views" | null>(null);
  const views = useTranslations("dashboard.share.views");
  const share = useTranslations("mobile.welper");
  const refetchSetup = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: welperKeys.checklist });
    void queryClient.invalidateQueries({ queryKey: welperKeys.profile });
  }, [queryClient]);

  const fullName = [profile.data?.firstName, profile.data?.lastName].filter(Boolean).join(" ").trim();
  const displayName = fullName || profile.data?.displayName || account?.email || "";
  const openDays = new Set((availability.data?.timeSlots ?? []).map((slot) => slot.dayOfWeek)).size;
  const state = payoutState(payout.data);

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

  return (
    <Screen>
      <Card tone="accent" size="4" style={styles.header}>
        <Avatar
          name={displayName}
          uri={profile.data?.photoUrl}
          size="5"
          verified={account?.emailVerified}
          verifiedLabel={tAccount("verified")}
        />
        <View style={[styles.headerText, stacked && styles.fullWidth]}>
          <Heading size="6" color="onAccent">
            {displayName}
          </Heading>
          {displayName !== account?.email && account?.email ? (
            <Text size="2" color="onAccent">
              {account.email}
            </Text>
          ) : null}
        </View>
      </Card>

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

      {setup.groups && !setup.groups.sectionAComplete ? (
        <WelperSetupCard part="goLive" onReturn={refetchSetup} />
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
          accessibilityLabel={[t("payouts"), payout.data && tPayout(`${state}.label`)].filter(Boolean).join(", ")}
          subtitle={stacked && payout.data ? tPayout(`${state}.label`) : undefined}
          subtitleLines={0}
          trailing={
            !stacked && payout.data ? (
              <Badge size="1" tone={PAYOUT_TONE[state]}>
                {tPayout(`${state}.label`)}
              </Badge>
            ) : undefined
          }
          onPress={() => router.push("/account/payout" as Href)}
        />
        <ListItem
          icon="cash-outline"
          title={tEarnings("entry")}
          onPress={() => router.push("/account/earnings" as Href)}
        />
      </ListSection>

      <ListSection header={t("profileHeader")} separatorInset={LIST_ICON_INSET}>
        {setup.discoverable && account && (
          <>
            <ListItem icon="share-outline" title={share("share")} onPress={() => setSharing("share")} />
            <ListItem icon="bar-chart-outline" title={views("title")} onPress={() => setSharing("views")} />
          </>
        )}
        <ListItem
          icon="camera-outline"
          title={t("photoAndBio")}
          {...detail(profile.data ? (profile.data.photoUrl ? t("rowPhotoAdded") : t("rowPhotoMissing")) : undefined)}
          onPress={() => router.push("/account/welper-profile" as Href)}
        />
        <ListItem
          icon="pricetags-outline"
          title={t("offerings")}
          {...detail(offerings.data ? t("rowServices", { count: offerings.data.length }) : undefined)}
          onPress={() => router.push("/account/services" as Href)}
        />
        <ListItem
          icon="map-outline"
          title={t("serviceArea")}
          {...detail(profile.data ? areaSummary || t("rowNotSet") : undefined)}
          onPress={() => router.push("/account/service-area" as Href)}
        />
        <ListItem
          icon="shield-checkmark-outline"
          title={t("backgroundCheck")}
          accessibilityLabel={[t("backgroundCheck"), checkStep && checkStep !== "notRequired" && tCheck(`${checkStep}.title`)].filter(Boolean).join(", ")}
          subtitle={stacked && checkStep && checkStep !== "notRequired" ? tCheck(`${checkStep}.title`) : undefined}
          subtitleLines={0}
          trailing={
            !stacked && checkStep && checkStep !== "notRequired" ? (
              <Badge size="1" tone={CHECK_TONE[checkStep]}>{tCheck(`${checkStep}.title`)}</Badge>
            ) : undefined
          }
          onPress={() => router.push("/account/background-check" as Href)}
        />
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
          icon="calendar-outline"
          title={subscription("title")}
          onPress={() => router.push("/account/calendar" as Href)}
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
          icon="help-buoy-outline"
          title={help("title")}
          subtitle={help("intro")}
          subtitleLines={0}
          onPress={() => router.push("/account/support")}
        />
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

      <ListSection>
        <ListItem
          icon="ban-outline"
          title={tSafety("listTitle")}
          onPress={() => router.push("/account/blocked" as Href)}
        />
        <ListItem
          icon="trash-outline"
          title={tAccount("deleteAccount")}
          onPress={() => router.push("/account/delete" as Href)}
        />
      </ListSection>

      <Button variant="soft" color="danger" onPress={handleSignOut}>
        {tAccount("signOut")}
      </Button>

      <Text size="1" color="muted" align="center" style={styles.meta}>
        {tAccount("version", { version: Constants.expoConfig?.version ?? "" })}
        {APP_VARIANT !== "production" ? ` · ${APP_VARIANT}` : ""}
      </Text>
      {sharing && account && setup.discoverable && (
        sharing === "share"
          ? <OwnerShareSheet id={account.id} onClose={() => setSharing(null)} />
          : <ProfileViewsSheet id={account.id} onClose={() => setSharing(null)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["4"], marginTop: SPACE["2"] },
  fullWidth: { flexBasis: "100%" },
  headerText: { flexGrow: 1, flexBasis: 176, gap: SPACE["2"] },
  meta: { marginTop: SPACE["2"] },
});

function OwnerShareSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("mobile.welper");
  const common = useTranslations("mobile.shell.common");
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState(false);
  const link = useTranslations("dashboard.share.handle");
  const query = usePublicWelper(id);
  const profile = query.data;
  const name = publicWelperDisplayName(profile);
  const base = WEB_URL + (profile?.handle ? `/w/${profile.handle}` : `/welper/${id}`);
  const url = base + "?src=link";
  const message = t("intro", { name });

  async function copy() {
    try {
      if (!await Clipboard.setStringAsync(url)) throw new Error();
      setCopied(true);
    } catch {
      setManual(true);
      Alert.alert(t("copyError"));
    }
  }

  return (
    <Sheet visible onClose={onClose} title={editing ? link("choose") : t("share")} closeLabel={t("closeShare")}>
      <ScrollView key={editing ? "edit" : "share"} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 16, padding: 20 }}>
        {query.isFetching ? <Text>{t("loading")}</Text> :
          query.isError || !profile || profile.welperId !== id ? (
            <>
              <Text>{t("shareUnavailable")}</Text>
              <Button onPress={() => void query.refetch()}>{common("retry")}</Button>
            </>
          ) : editing && !profile.handle ? (
            <HandleEditor profile={profile} onBack={() => setEditing(false)} onSaved={() => {
              setEditing(false);
              setCopied(false);
              setManual(false);
              void query.refetch();
            }} />
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar name={name} uri={profile.profilePhotoUrl} size="4" decorative />
                <Text weight="semibold" style={{ flex: 1 }}>{name}</Text>
              </View>
              <Text>{message}</Text>
              <ProfileQr key={base} target={base + "?src=qr"} />
              {(manual || profile.handle) && <Text selectable color="muted">{manual ? url : base}</Text>}
              <Button onPress={() => {
                void Share.share(Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}` })
                  .catch(() => Alert.alert(t("shareError")));
              }}>{t("share")}</Button>
              <Button variant="outline" onPress={() => void copy()}>{t(copied ? "copied" : "copy")}</Button>
              {!profile.handle && <Button variant="ghost" onPress={() => setEditing(true)}>{link("choose")}</Button>}
            </>
          )}
      </ScrollView>
    </Sheet>
  );
}

function ProfileQr({ target }: { target: string }) {
  const t = useTranslations("mobile.welper");
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void QRCode.toString(target, { type: "svg", width: 768, margin: 4, errorCorrectionLevel: "M" })
      .then(svg => setUri("data:image/svg+xml;base64," + btoa(svg)))
      .catch(() => setFailed(true));
  }, [target]);

  if (failed) return <Text color="muted">{t("qrFailed")}</Text>;
  return (
    <View style={{ alignItems: "center", gap: 6 }}>
      <Image source={uri} contentFit="contain" style={{ width: 224, maxWidth: "100%", height: 224, borderRadius: 12 }}
        accessibilityLabel={t("scan")} onError={() => setFailed(true)} />
      <Text size="2" weight="semibold">{t("scan")}</Text>
    </View>
  );
}
