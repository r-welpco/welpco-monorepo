import { visitLabel, useDateLocale } from "@/features/booking/format";
import type { BookingSearch } from "@welpco/domain";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Avatar, Badge, Button, Card, Heading, Icon, PAGE_GUTTER, Sheet, SPACE, Text, type IconName } from "@welpco/ui-native";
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
  welperPhotoUrl?: string | null;
  /** Name of that service, for the "saved" summary. */
  serviceName?: string | null;
  /** The service the guest tapped Book on. With it, booking resumes after sign-up; without, the profile reopens. */
  offeringId?: string | null;
  typeId?: string;
  search?: BookingSearch;
}

/**
 * Shown when a guest tries to book. The welper and service are remembered
 * (on the device, so closing the app during sign-up doesn't lose them) and
 * the entry point resumes the booking once the account exists (see
 * `app/index.tsx`).
 */
export function AccountPrompt({
  visible,
  onClose,
  welperId,
  welperName,
  welperPhotoUrl,
  serviceName,
  offeringId,
  typeId,
  search,
}: AccountPromptProps) {
  const t = useTranslations("mobile.onboarding.guest.prompt");
  const router = useRouter();
  const when = visitLabel(search ?? {}, useDateLocale());

  const leaveFor = (path: "/sign-up" | "/login") => {
    setPendingLink(offeringId ? { kind: "book", welperId, offeringId, typeId, search } : { kind: "welper", welperId });
    onClose();
    router.push(path);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t("sheetTitle")} closeLabel={t("close")}>
      <View style={styles.body}>
        <View style={styles.copy}>
          <Heading size="6">{t("title", { name: welperName })}</Heading>
          <Text color="muted">{t(offeringId ? "bodyBooking" : "body")}</Text>
        </View>
        {offeringId && serviceName ? (
          <Card
            style={styles.summary}
            accessible
            accessibilityLabel={[`${t("saved")}: ${serviceName}, ${welperName}`, when].filter(Boolean).join(", ")}
          >
            <Avatar name={welperName} uri={welperPhotoUrl} size="3" decorative />
            <View style={styles.flex}>
              <Text weight="semibold">
                {serviceName}
              </Text>
              <Text size="2" color="muted" numberOfLines={1}>
                {welperName}
              </Text>
              {when ? <Text size="2" color="primary">{when}</Text> : null}
            </View>
            <Badge tone="success" icon="checkmark" size="1">
              {t("saved")}
            </Badge>
          </Card>
        ) : null}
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
  summary: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  benefits: { gap: SPACE["3"] },
  benefit: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  actions: { gap: SPACE["3"] },
  flex: { flex: 1 },
});
