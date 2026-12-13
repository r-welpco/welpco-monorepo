import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  accountDeletionBlockersOf,
  deleteAccount,
  type AccountDeletionBlocker,
} from "@welpco/api-client/services/user-service";
import { Button, Callout, Card, confirmAction, Heading, IconButton, Screen, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useTranslations } from "@/i18n";

const CONSEQUENCES = ["signedOut", "open", "kept", "erased"] as const;

/**
 * Account → Delete account: what it means, then one confirmed tap. The backend
 * refuses while bookings, payments, payouts or disputes are open and says
 * which; the account is deactivated at once and erased 30 days later.
 */
export function DeleteAccountScreen() {
  const { colors } = useTheme();
  const t = useTranslations("mobile.account.delete");
  const tBlockers = useTranslations("dashboard.settingsForms.deleteBlockers");
  const router = useRouter();
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [blockers, setBlockers] = useState<AccountDeletionBlocker[] | null>(null);
  const [failed, setFailed] = useState(false);

  async function handleDelete() {
    const ok = await confirmAction({
      title: t("confirmTitle"),
      message: t("confirmMessage"),
      confirmLabel: t("confirm"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;

    setBusy(true);
    setBlockers(null);
    setFailed(false);
    try {
      await deleteAccount();
    } catch (error) {
      const found = accountDeletionBlockersOf(error);
      if (found) setBlockers(found);
      else setFailed(true);
      setBusy(false);
      return;
    }
    // The session is already dead on the server; this clears it on the phone.
    await signOut();
  }

  return (
    <Screen
      header={
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        </View>
      }
    >
      <View style={styles.titles}>
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        <Text color="muted">{t("intro")}</Text>
      </View>

      {/* Above the list, so the answer shows without scrolling. */}
      {blockers ? (
        <Callout tone="warning" title={t("blockedTitle")}>
          {blockers.map((blocker) => `• ${tBlockers(blocker)}`).join("\n")}
        </Callout>
      ) : null}
      {failed ? <Callout tone="danger">{t("failed")}</Callout> : null}

      <Card style={[styles.list, { backgroundColor: colors.roles.danger[2], borderColor: colors.roles.danger[6] }]}>
        {CONSEQUENCES.map((key) => (
          <View key={key} style={styles.row}>
            <Text color="danger">•</Text>
            <Text style={styles.rowText}>{t(`consequence.${key}`)}</Text>
          </View>
        ))}
      </Card>
      <Text size="2" color="muted">
        {t("supportNote")}
      </Text>

      <Button variant="soft" color="danger" loading={busy} onPress={() => void handleDelete()}>
        {t("submit")}
      </Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center" },
  titles: { gap: SPACE[2] },
  list: { gap: SPACE[3] },
  row: { flexDirection: "row", gap: SPACE[2] },
  rowText: { flex: 1 },
});
