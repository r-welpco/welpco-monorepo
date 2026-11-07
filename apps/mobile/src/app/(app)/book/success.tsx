import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { formatOfferingCategoryLabel } from "@welpco/domain";
import {
  BottomBar,
  Button,
  Card,
  Heading,
  Icon,
  type IconName,
  Screen,
  SPACE,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useBookingFlow } from "@/features/booking/booking-flow";
import { useCategoryDisplayName } from "@/features/booking/copy";
import { formatBookingDate, formatTimeRange, useDateLocale } from "@/features/booking/format";
import { useTranslations } from "@/i18n";
import { PushPrompt } from "@/features/notifications/push-prompt";

/** Request sent: what was requested, what happens next, and where to follow it. */
export default function BookingSuccess() {
  const t = useTranslations("mobile.booking.success");
  const router = useRouter();
  const { colors } = useTheme();
  const dateLocale = useDateLocale();
  const displayName = useCategoryDisplayName();
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { draft, welperName, offering } = useBookingFlow();

  const service = offering ? formatOfferingCategoryLabel(offering, displayName) : "";
  const when =
    draft.date && draft.startTime && draft.endTime
      ? { date: formatBookingDate(draft.date, dateLocale), time: formatTimeRange(draft.startTime, draft.endTime, dateLocale) }
      : null;

  const steps: { icon: IconName; text: string }[] = [
    { icon: "person-circle-outline", text: t("nextReview", { name: welperName }) },
    { icon: "card-outline", text: t("nextHold") },
    { icon: "notifications-outline", text: t("nextUpdates") },
  ];

  return (
    <Screen
      footer={
        <BottomBar>
          {bookingId ? (
            // Replaces the whole modal in the app stack with the booking detail.
            <Button onPress={() => router.replace(`/bookings/${bookingId}`)}>{t("viewBooking")}</Button>
          ) : null}
          <Button variant={bookingId ? "soft" : "solid"} onPress={() => router.dismissTo("/explore")}>
            {t("done")}
          </Button>
        </BottomBar>
      }
    >
      <View style={styles.hero} accessible accessibilityRole="header" accessibilityLabel={`${t("title")}. ${t("message", { name: welperName })}`}>
        <View style={[styles.badge, { backgroundColor: colors.roles.success[3], borderColor: colors.roles.success[6] }]}>
          <Icon name="checkmark" size={40} color="success" />
        </View>
        <Heading size="7" align="center">
          {t("title")}
        </Heading>
        <Text color="muted" align="center">
          {t("message", { name: welperName })}
        </Text>
        {service && when ? (
          <Text size="2" weight="medium" align="center">
            {t("summary", { service, date: when.date, time: when.time })}
          </Text>
        ) : null}
      </View>

      <PushPrompt variant="customer" name={welperName} />

      <Card style={styles.next}>
        <Heading size="4">{t("nextTitle")}</Heading>
        {steps.map((step) => (
          <View key={step.icon} style={styles.step}>
            <Icon name={step.icon} size={24} color="primary" />
            <Text style={styles.stepText}>{step.text}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: SPACE["3"], paddingTop: SPACE["6"], paddingBottom: SPACE["2"] },
  badge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACE["2"],
  },
  next: { gap: SPACE["4"] },
  step: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["3"] },
  stepText: { flex: 1 },
});
