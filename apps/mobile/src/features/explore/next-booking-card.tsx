import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import {
  canMessageBookingParticipant,
  bookingStatusKey,
  parseDateOnly,
  publicWelperDisplayName,
  serviceTodayIso,
} from "@welpco/domain";
import { VisitHeading } from "@/features/bookings/visit-heading";
import { Button, Card, Heading, SPACE, Text } from "@welpco/ui-native";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { formatTimeRange } from "@/features/welper/format";
import { daysUntil } from "@/features/bookings/grouping";
import { useNow } from "@/features/jobs/use-now";
import { useCategoryDisplayName } from "./category-display";

/** "Today", "Tomorrow" or "Sat, Nov 8", plus the time range when known. */
function useWhenLabel(booking: BookingItem): string | null {
  const t = useTranslations("mobile.explore.nextBooking");
  const locale = useLocale();
  const now = useNow(30_000);
  const date = parseDateOnly(booking.scheduledDate);
  if (!date) return null;
  const days = daysUntil(booking.scheduledDate, serviceTodayIso(booking.timezoneName, now));
  const day =
    days === 0
      ? t("today")
      : days === 1
        ? t("tomorrow")
        : new Intl.DateTimeFormat(dateLocale(locale), { weekday: "short", month: "short", day: "numeric" }).format(date);
  const { scheduledStartTime: start, scheduledEndTime: end } = booking;
  return start && end ? `${day} · ${formatTimeRange(start, end, dateLocale(locale))}` : day;
}

/** The customer's next booking: the screen's one featured block, with its two next steps. */
export function NextBookingCard({ booking }: { booking: BookingItem }) {
  const { fontScale } = useWindowDimensions();
  const actionStyle = [styles.action, { flexBasis: 120 * fontScale }];
  const router = useRouter();
  const t = useTranslations("mobile.explore.nextBooking");
  const ts = useTranslations("dashboard.bookings.displayStatus");
  const categoryName = useCategoryDisplayName();
  const name = publicWelperDisplayName({ displayName: booking.welperDisplayName }, t("welperFallback"));
  const service = booking.offeringLabel ? categoryName(booking.offeringLabel) : null;
  const status = ts(bookingStatusKey(booking.status));
  const when = useWhenLabel(booking);
  const canMessage = canMessageBookingParticipant(booking);
  // Route owned by the bookings feature; typed routes catch up once it exists.
  const open = () => router.push(`/bookings/${booking.id}` as Href);

  return (
    <Card tone="brand">
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={[when, service, name, status].filter(Boolean).join(", ")}
        accessibilityHint={t("openHint")}
        style={({ pressed }) => [styles.summary, { opacity: pressed ? 0.92 : 1 }]}
      >
        <VisitHeading status={status} offering={booking.offeringLabel} />
        <View style={styles.body}>
          <Heading size="5" color="onBrand">
            {when ?? name}
          </Heading>
          <Text size="2" color="onBrandMuted">
            {[service, when ? name : null].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </Pressable>
      <View style={styles.actions}>
        {canMessage ? (
          <Button
            size="2"
            onBrand
            icon="chatbubble-outline"
            style={actionStyle}
            onPress={() => router.push({ pathname: "/chat/[bookingId]", params: { bookingId: booking.id } })}
          >
            {t("message")}
          </Button>
        ) : null}
        <Button size="2" variant="outline" onBrand style={actionStyle} onPress={open}>
          {t("details")}
        </Button>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { gap: SPACE["3"] },
  body: { gap: SPACE["1"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  action: { flexGrow: 1, minHeight: 44 },
});
