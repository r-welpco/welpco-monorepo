import { Pressable, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import {
  canMessageBookingParticipant,
  isBookingStatus,
  parseDateOnly,
  publicWelperDisplayName,
  todayLocalIso,
} from "@welpco/domain";
import { Badge, Button, Card, Heading, Icon, SPACE, Text } from "@welpco/ui-native";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { formatTimeRange } from "@/features/welper/format";
import { useCategoryDisplayName } from "./category-display";

/** "Today", "Tomorrow" or "Sat, Nov 8", plus the time range when known. */
function useWhenLabel(booking: BookingItem): string | null {
  const t = useTranslations("mobile.explore.nextBooking");
  const locale = useLocale();
  const date = parseDateOnly(booking.scheduledDate);
  if (!date) return null;
  const today = todayLocalIso();
  const tomorrow = todayLocalIso(new Date(Date.now() + 86_400_000));
  const day =
    booking.scheduledDate === today
      ? t("today")
      : booking.scheduledDate === tomorrow
        ? t("tomorrow")
        : new Intl.DateTimeFormat(dateLocale(locale), { weekday: "short", month: "short", day: "numeric" }).format(date);
  const { scheduledStartTime: start, scheduledEndTime: end } = booking;
  return start && end ? `${day} · ${formatTimeRange(start, end, dateLocale(locale))}` : day;
}

/** The customer's next booking: the screen's one featured block, with its two next steps. */
export function NextBookingCard({ booking }: { booking: BookingItem }) {
  const router = useRouter();
  const t = useTranslations("mobile.explore.nextBooking");
  const ts = useTranslations("dashboard.bookings.status");
  const categoryName = useCategoryDisplayName();
  const name = publicWelperDisplayName({ displayName: booking.welperDisplayName }, t("welperFallback"));
  const service = booking.offeringLabel ? categoryName(booking.offeringLabel) : null;
  const status = isBookingStatus(booking.status) ? ts(booking.status) : null;
  const when = useWhenLabel(booking);
  const canMessage = canMessageBookingParticipant(booking);
  // Route owned by the bookings feature; typed routes catch up once it exists.
  const open = () => router.push(`/bookings/${booking.id}` as Href);

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={[when, service, name, status].filter(Boolean).join(", ")}
      accessibilityHint={t("openHint")}
    >
      {({ pressed }) => (
        <Card tone="brand" style={{ opacity: pressed ? 0.92 : 1 }}>
          {status ? (
            <View style={styles.status}>
              <Badge tone="onBrand">{status}</Badge>
              <Icon name="calendar-outline" size={20} color="onBrand" />
            </View>
          ) : null}
          <View style={styles.body}>
            <Heading size="5" color="onBrand" numberOfLines={2}>
              {when ?? name}
            </Heading>
            <Text size="2" color="onBrandMuted">
              {[service, when ? name : null].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <View style={styles.actions}>
            {canMessage ? (
              <Button
                size="2"
                onBrand
                icon="chatbubble-outline"
                style={styles.action}
                onPress={() => router.push({ pathname: "/chat/[bookingId]", params: { bookingId: booking.id } })}
              >
                {t("message")}
              </Button>
            ) : null}
            <Button size="2" variant="outline" onBrand style={styles.action} onPress={open}>
              {t("details")}
            </Button>
          </View>
        </Card>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] },
  body: { gap: SPACE["1"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  action: { flexGrow: 1, flexBasis: 116, minHeight: 44 },
});
