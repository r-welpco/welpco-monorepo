import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getUnreadCount } from "@welpco/api-client/services/notification-service";
import { useAuth } from "@/auth/auth-context";
import { API_URL, APP_VARIANT } from "@/lib/config";

/**
 * Phase 0 signed-in screen: shows the account and makes one authenticated
 * call through a shared service to prove the token + refresh wiring.
 */
export default function HomeScreen() {
  const { account, signOut } = useAuth();
  const [unread, setUnread] = useState<string>("…");

  useEffect(() => {
    getUnreadCount()
      .then((res) => setUnread(String(res.count)))
      .catch(() => setUnread("unavailable"));
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.title}>Signed in</Text>
        <Row label="Email" value={account?.email ?? "—"} />
        <Row label="Account type" value={account?.accountType ?? "—"} />
        <Row label="Email verified" value={account ? String(account.emailVerified) : "—"} />
        <Row label="Unread notifications" value={unread} />

        <Pressable style={styles.button} onPress={signOut} accessibilityRole="button">
          <Text style={styles.buttonText}>Sign out</Text>
        </Pressable>

        <Text style={styles.meta}>
          {APP_VARIANT} · {API_URL}
        </Text>
      </View>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 24, gap: 14 },
  title: { fontSize: 28, fontWeight: "700", marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  rowLabel: { fontSize: 15, opacity: 0.7 },
  rowValue: { fontSize: 15, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  button: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#c7c7cc",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  buttonText: { fontSize: 16, fontWeight: "600" },
  meta: { marginTop: "auto", fontSize: 12, opacity: 0.5, textAlign: "center" },
});
