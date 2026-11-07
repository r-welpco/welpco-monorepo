import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { getUnreadCount } from "@welpco/api-client/services/notification-service";
import { Button, Callout, Card, Heading, Screen, SPACE, Text } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useTranslations } from "@/i18n";
import { API_URL, APP_VARIANT } from "@/lib/config";

/**
 * Phase 0 signed-in screen: shows the account and makes one authenticated
 * call through a shared service to prove the token + refresh wiring.
 */
export default function HomeScreen() {
  const { account, signOut, afterSignup, clearAfterSignup } = useAuth();
  const t = useTranslations("mobile.verify");
  const router = useRouter();
  const [unread, setUnread] = useState<string>("…");

  // Right after finishing signup, go straight to the verification code (D3).
  useEffect(() => {
    if (afterSignup !== "verify-email") return;
    clearAfterSignup();
    router.push("/verify-email");
  }, [afterSignup, clearAfterSignup, router]);

  useEffect(() => {
    getUnreadCount()
      .then((res) => setUnread(String(res.count)))
      .catch(() => setUnread("Unavailable"));
  }, []);

  return (
    <Screen>
      <Heading size="7">Signed in</Heading>

      {account && !account.emailVerified ? (
        <View style={styles.banner}>
          <Callout tone="warning" title={t("bannerTitle")}>
            {t("bannerBody", { email: account.email })}
          </Callout>
          <Button variant="soft" color="warning" onPress={() => router.push("/verify-email")}>
            {t("bannerAction")}
          </Button>
        </View>
      ) : null}

      <Card>
        <Row label="Email" value={account?.email ?? "—"} />
        <Row label="Account type" value={account?.accountType ?? "—"} />
        <Row label="Email verified" value={account ? (account.emailVerified ? "Yes" : "No") : "—"} />
        <Row label="Unread notifications" value={unread} />
      </Card>

      <Button variant="outline" color="neutral" onPress={signOut}>
        Sign out
      </Button>

      <Text size="1" color="muted" align="center" style={styles.meta}>
        {APP_VARIANT} · {API_URL}
      </Text>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text size="2" color="muted">
        {label}
      </Text>
      <Text size="2" weight="medium" style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", gap: SPACE["3"] },
  value: { flexShrink: 1, textAlign: "right" },
  meta: { marginTop: "auto" },
  banner: { gap: SPACE["2"] },
});
