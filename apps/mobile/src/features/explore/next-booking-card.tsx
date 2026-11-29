import { Pressable, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import {
  bookingStatusTone,
  isBookingStatus,
  parseDateOnly,
  publicWelperDisplayName,
  todayLocalIso,
} from "@welpco/domain";
import { Avatar, Badge, Card, Icon, SPACE, Text, useTheme } from "@welpco/ui-native";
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

/** The customer's next booking, tappable through to its detail. */
export function NextBookingCard({ booking }: { booking: BookingItem }) {
  const router = useRouter();
  const { colors } = useTheme();
  const t = useTranslations("mobile.explore.nextBooking");
  const ts = useTranslations("dashboard.bookings.status");
  const categoryName = useCategoryDisplayName();
  const name = publicWelperDisplayName({ displayName: booking.welperDisplayName }, t("welperFallback"));
  const service = booking.offeringLabel ? categoryName(booking.offeringLabel) : null;
  const status = isBookingStatus(booking.status) ? ts(booking.status) : null;
  const when = useWhenLabel(booking);

  return (
    <Pressable
      // Route owned by the bookings feature; typed routes catch up once it exists.
      onPress={() => router.push(`/bookings/${booking.id}` as Href)}
      accessibilityRole="button"
      accessibilityLabel={[name, service, when, status].filter(Boolean).join(", ")}
      accessibilityHint={t("openHint")}
    >
      {({ pressed }) => (
        <Card style={pressed ? { backgroundColor: colors.roles.neutral[3] } : null}>
          <View style={styles.row}>
            <Avatar name={name} uri={booking.welperPhotoUrl} size="4" decorative />
            <View style={styles.body}>
              <Text weight="medium" numberOfLines={1}>
                {name}
              </Text>
              {service ? (
                <Text size="2" color="muted" numberOfLines={1}>
                  {service}
                </Text>
              ) : null}
            </View>
            {status ? (
              <Badge size="1" tone={bookingStatusTone(booking.status)}>
                {status}
              </Badge>
            ) : null}
          </View>
          {when ? (
            <View style={[styles.when, { borderTopColor: colors.border }]}>
              <Icon name="calendar-outline" size={16} color="muted" />
              <Text size="2" style={styles.body}>
                {when}
              </Text>
              <Icon name="chevron-forward" size={18} color={colors.roles.neutral[8]} />
            </View>
          ) : null}
        </Card>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  body: { flex: 1, gap: 2 },
  when: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["2"],
    paddingTop: SPACE["3"],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
