import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { calendarLink } from "@welpco/api-client/services/calendar-service";
import { Button, Callout, Card, Heading, IconButton, Screen, SPACE, Text, useToast } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { API_URL } from "@/lib/config";

export default function CalendarSubscriptionScreen() {
  const t = useTranslations("mobile.bookings.subscription");
  const router = useRouter();
  const toast = useToast();
  const [link, setLink] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    calendarLink(API_URL).then(value => {
      if (active) { setLink(value); setFailed(false); setConfirm(false); }
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []));

  async function update(action: "get" | "enable" | "revoke") {
    setBusy(true);
    try {
      setLink(await calendarLink(API_URL, action));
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
          ) : link === undefined ? <Text>{t("loading")}</Text> : (
            <>
              {link && <Callout tone="success" title={t("active")}>{t("steps")}</Callout>}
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
                  <Button onPress={() => void copy()}>{t("copy")}</Button>
                  <Button variant="ghost" color="neutral" onPress={() => setConfirm(true)}>{t("stop")}</Button>
                </>
              )}
            </>
          )}
        </Card>
      </View>
    </Screen>
  );
}
