import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { formatOfferingCategoryLabel } from "@welpco/domain";
import {
  BottomBar,
  Button,
  Card,
  Heading,
  Icon,
  Screen,
  SPACE,
  Text,
  Timeline,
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
  const tr = useTranslations("mobile.booking.repeat");
  const { bookingId, repeat } = useLocalSearchParams<{ bookingId?: string; repeat?: string }>();
  const { draft, welperName, offering } = useBookingFlow();

  const service = offering ? formatOfferingCategoryLabel(offering, displayName) : "";
  const when =
    draft.date && draft.startTime && draft.endTime
      ? { date: formatBookingDate(draft.date, dateLocale), time: formatTimeRange(draft.startTime, draft.endTime, dateLocale) }
      : null;

  const steps = [
    { text: t("nextReview", { name: welperName }) },
    { text: t("nextHold") },
    { text: t("nextUpdates") },
    ...(repeat ? [{ text: tr("successNote", { name: welperName }) }] : []),
  ];

  return (
    <Screen
      footer={
        <BottomBar>
          {bookingId ? (
            // Replaces the whole modal in the app stack with the booking detail.
            <Button onPress={() => router.replace(`/bookings/${bookingId}`)}>{t("viewBooking")}</Button>
          ) : null}
          <Button variant={bookingId ? "outline" : "solid"} color={bookingId ? "neutral" : "primary"} onPress={() => router.dismissTo("/explore")}>
            {t("done")}
          </Button>
        </BottomBar>
      }
    >
      <Card tone="brand" style={styles.art}>
        <View style={[styles.disc, { backgroundColor: colors.accentSurface }]}>
          <Icon name="calendar-outline" size={28} color={colors.onAccentSurface} />
          <View style={[styles.tick, { backgroundColor: colors.onAccentSurface, borderColor: colors.accentSurface }]}>
            <Icon name="checkmark" size={14} color={colors.accentSurface} />
          </View>
        </View>
        <View style={styles.hero} accessible accessibilityRole="header" accessibilityLabel={`${t("title")}. ${t("message", { name: welperName })}`}>
          <Heading size="7" color="onBrand">{t("title")}</Heading>
          <Text color="onBrandMuted">{t("message", { name: welperName })}</Text>
          {service && when ? (
            <Text size="2" color="onBrand" weight="semibold">
              {t("summary", { service, date: when.date, time: when.time })}
            </Text>
          ) : null}
        </View>
      </Card>

      <PushPrompt variant="customer" name={welperName} />

      <Card style={styles.next}>
        <Heading size="4" color="primary">
          {t("nextTitle")}
        </Heading>
        <Timeline numbered items={steps.map((step) => ({ title: step.text }))} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  art: { padding: SPACE["5"], gap: SPACE["3"] },
  tick: {
    position: "absolute", right: -3, bottom: -2, width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, alignItems: "center", justifyContent: "center",
  },
  disc: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  hero: { gap: SPACE["2"] },
  next: { gap: SPACE["4"] },
});
