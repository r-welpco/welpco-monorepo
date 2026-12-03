import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Heading, Icon, PAGE_GUTTER, Sheet, SPACE, Text, type IconName } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { setPendingLink } from "@/links/targets";

const BENEFITS: { icon: IconName; key: "benefitMessage" | "benefitPay" | "benefitBookings" }[] = [
  { icon: "chatbubble-ellipses-outline", key: "benefitMessage" },
  { icon: "card-outline", key: "benefitPay" },
  { icon: "calendar-outline", key: "benefitBookings" },
];

export interface AccountPromptProps {
  visible: boolean;
  onClose: () => void;
  welperId: string;
  welperName: string;
  /** The service the guest tapped Book on. With it, booking resumes after sign-up; without, the profile reopens. */
  offeringId?: string | null;
}

/**
 * Shown when a guest tries to book. The welper and service are remembered
 * (on the device, so closing the app during sign-up doesn't lose them) and
 * the entry point resumes the booking once the account exists (see
 * `app/index.tsx`).
 */
export function AccountPrompt({ visible, onClose, welperId, welperName, offeringId }: AccountPromptProps) {
  const t = useTranslations("mobile.onboarding.guest.prompt");
  const router = useRouter();

  const leaveFor = (path: "/sign-up" | "/login") => {
    setPendingLink(offeringId ? { kind: "book", welperId, offeringId } : { kind: "welper", welperId });
    onClose();
    router.push(path);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t("sheetTitle")} closeLabel={t("close")}>
      <View style={styles.body}>
        <View style={styles.copy}>
          <Heading size="6">{t("title", { name: welperName })}</Heading>
          <Text color="muted">{t("body")}</Text>
        </View>
        <View style={styles.benefits}>
          {BENEFITS.map((benefit) => (
            <View key={benefit.key} style={styles.benefit}>
              <Icon name={benefit.icon} size={20} color="primary" />
              <Text style={styles.flex}>{t(benefit.key)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.actions}>
          <Button onPress={() => leaveFor("/sign-up")}>{t("create")}</Button>
          <Button variant="outline" onPress={() => leaveFor("/login")}>
            {t("signIn")}
          </Button>
          <Button variant="ghost" onPress={onClose}>
            {t("keepBrowsing")}
          </Button>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACE["6"], padding: PAGE_GUTTER, paddingTop: SPACE["5"] },
  copy: { gap: SPACE["2"] },
  benefits: { gap: SPACE["3"] },
  benefit: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  actions: { gap: SPACE["3"] },
  flex: { flex: 1 },
});
