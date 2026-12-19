import { useCallback, useState } from "react";
import { Platform, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { calendarSubscription, calendarProviders, type CalendarProvider, type CalendarSubscription } from "@welpco/api-client/services/calendar-service";
import { Button, Callout, Card, Heading, IconButton, Screen, SegmentedControl, SPACE, Text, useToast } from "@welpco/ui-native";
import { formatInstant } from "@/features/bookings/schedule";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { API_URL } from "@/lib/config";

export default function CalendarSubscriptionScreen() {
  const t = useTranslations("mobile.bookings.subscription");
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<CalendarSubscription>();
  const link = data?.link;
  const [provider, setProvider] = useState<CalendarProvider>(Platform.OS === "ios" ? "apple" : "google");
  const lastRequest = formatInstant(data?.lastRequestedAt, dateLocale(useLocale()));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    calendarSubscription(API_URL).then(value => {
      if (active) { setData(value); setFailed(false); setConfirm(false); }
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []));

  async function update(action: "get" | "enable" | "revoke") {
    setBusy(true);
    try {
      setData(await calendarSubscription(API_URL, action));
      setConfirm(false);
      setFailed(false);
      if (action === "revoke") toast.show({ message: t("revoked"), tone: "neutral" });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      const copied = await Clipboard.setStringAsync(link, {
        android: { isSensitive: true },
        ios: { localOnly: true, expiresAt: new Date(Date.now() + 5 * 60_000) },
      });
      toast.show({ message: t(copied ? "copied" : "copyFailed"), tone: copied ? "success" : "danger" });
    } catch {
      toast.show({ message: t("copyFailed"), tone: "danger" });
    }
  }

  return (
    <Screen header={<View style={{ alignItems: "flex-start" }}>
      <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
    </View>}>
      <View style={{ gap: SPACE["4"] }}>
        <Heading size="7" accessibilityRole="header">{t("title")}</Heading>
        <Text color="muted">{t("intro")}</Text>
        <Card style={{ gap: SPACE["4"] }}>
          {failed ? (
            <>
              <Callout tone="danger">{t("failed")}</Callout>
              <Button disabled={busy} onPress={() => void update("get")}>{t("retry")}</Button>
            </>
          ) : !data ? <Text>{t("loading")}</Text> : (
            <>
              {link && !confirm && (
                <>
                  <Heading size="4">{t("choose")}</Heading>
                  <SegmentedControl<CalendarProvider>
                    accessibilityLabel={t("choose")} segments={calendarProviders} value={provider} onChange={setProvider}
                  />
                  <Text size="2" accessibilityLiveRegion="polite">{t(provider)}</Text>
                  <Text size="2" color="muted">{t("reconnect")}</Text>
                </>
              )}
              <Text size="2" color="muted">{t("privacy")}</Text>
              {!link ? (
                <Button disabled={busy} onPress={() => void update("enable")}>{t("create")}</Button>
              ) : confirm ? (
                <>
                  <Callout tone="warning">{t("confirm")}</Callout>
                  <Button variant="soft" disabled={busy} onPress={() => setConfirm(false)}>{t("cancel")}</Button>
                  <Button color="danger" disabled={busy} onPress={() => void update("revoke")}>{t("stop")}</Button>
                </>
              ) : (
                <>
                  <Button disabled={busy} onPress={() => void copy()}>{t("copy")}</Button>
                  <Callout
                    tone={lastRequest ? "success" : "info"}
                    accessibilityLiveRegion="polite"
                    title={lastRequest ? t("last", { time: lastRequest }) : t("waiting")}
                  >
                    {lastRequest ? t("requestedHelp") : t("waitingHelp")}
                  </Callout>
                  <Button variant="soft" loading={busy} onPress={() => void update("get")}>{t("check")}</Button>
                  <Button variant="ghost" color="neutral" disabled={busy} onPress={() => setConfirm(true)}>{t("stop")}</Button>
                </>
              )}
            </>
          )}
        </Card>
      </View>
    </Screen>
  );
}
