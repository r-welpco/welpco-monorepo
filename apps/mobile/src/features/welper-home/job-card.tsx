import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { todayLocalIso } from "@welpco/domain";
import { useQueryClient } from "@tanstack/react-query";
import { Avatar, Badge, Button, Card, Icon, Skeleton, SkeletonText, SPACE, Text, useTheme } from "@welpco/ui-native";
import { welperKeys } from "@/data/welper";
import { useCheckIn } from "@/features/jobs/use-check-in";
import { bookingStartMs, formatBookingDate, formatTimeRange } from "@/features/bookings/schedule";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { checkInState, countdown, type Countdown } from "./today";

type T = ReturnType<typeof useTranslations<"mobile.welperShell.today">>;

/** "Today · 2:00 – 4:00 p.m.", "Tomorrow · …" or "Sat, Nov 8 · …". */
export function whenLabel(booking: BookingItem, intlLocale: string, t: T, now: number): string | null {
  const today = todayLocalIso(new Date(now));
  const tomorrow = todayLocalIso(new Date(now + 86_400_000));
  const day =
    booking.scheduledDate === today
      ? t("today")
      : booking.scheduledDate === tomorrow
        ? t("tomorrow")
        : formatBookingDate(booking.scheduledDate, intlLocale);
  const time = formatTimeRange(booking.scheduledStartTime, booking.scheduledEndTime, intlLocale);
  return [day, time].filter(Boolean).join(" · ") || null;
}

function countdownLabel(value: Countdown, t: T): string {
  switch (value.kind) {
    case "overdue":
      return t("countdown.overdue");
    case "minutes":
      return t("countdown.minutes", { minutes: value.minutes });
    case "hours":
      return value.minutes > 0
        ? t("countdown.hoursMinutes", { hours: value.hours, minutes: value.minutes })
        : t("countdown.hours", { hours: value.hours });
    case "days":
      return t("countdown.days", { days: value.days });
  }
}

function addressLine(address: BookingItem["address"]): string | null {
  if (!address) return null;
  return [address.streetAddress, address.city].filter((part) => part?.trim()).join(", ") || null;
}

/**
 * A job on Today: "now" for the one under way, "next" for the next accepted
 * one (with countdown and check-in window). Opens the job detail.
 */
export function JobCard({ booking, variant, now }: { booking: BookingItem; variant: "now" | "next"; now: number }) {
  const t = useTranslations("mobile.welperShell.today");
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 320;
  const { colors } = useTheme();
  const format = useBookingFormat();
  const tWeb = useTranslations("dashboard.bookingsDetail");
  const queryClient = useQueryClient();
  const refreshToday = () => void queryClient.invalidateQueries({ queryKey: welperKeys.today });
  let canCheckIn = false;
  const name = booking.customerFirstName?.trim() || t("customerFallback");
  const service = format.serviceName(booking);
  const when = whenLabel(booking, format.intlLocale, t, now);
  const { checkIn, checkingIn } = useCheckIn(booking.id, {
    summary: [name, service, when].filter(Boolean).join(" · "),
    onCheckedIn: refreshToday,
    onTooEarly: refreshToday,
  });
  const address = addressLine(booking.address);
  const start = bookingStartMs(booking);

  let status: { text: string; icon: "time-outline" | "checkmark-circle" | "alert-circle-outline"; color: "muted" | "success" | "warning" } | null = null;
  if (variant === "now") {
    status = { text: t("now.hint"), icon: "time-outline", color: "muted" };
  } else {
    const window = checkInState(booking, now);
    if (window?.kind === "open") {
      canCheckIn = true;
      status = { text: t("checkIn.open"), icon: "checkmark-circle", color: "success" };
    } else if (window?.kind === "opensAt") {
      // In the job's zone, like the rest of the job's times.
      const time = format.instant(new Date(window.at).toISOString(), booking.timezoneName, {
        hour: "numeric",
        minute: "2-digit",
      });
      status = { text: t("checkIn.opensAt", { time }), icon: "time-outline", color: "muted" };
    } else if (start !== null && countdown(start, now).kind === "overdue") {
      status = { text: t("countdown.overdue"), icon: "alert-circle-outline", color: "warning" };
    }
  }
  // "now" is drawn on the solid brand block, so its text and icons switch to the on-brand colours.
  const onBrand = variant === "now";
  const fg = onBrand ? { color: colors.onBrandSurface } : null;
  const soft = onBrand ? { color: colors.onBrandSurfaceMuted } : null;
  const iconMuted = onBrand ? colors.onBrandSurfaceMuted : "muted";
  const countdownText = variant === "next" && start !== null && start > now ? countdownLabel(countdown(start, now), t) : null;

  return (
    <Pressable
      onPress={() => router.push({ pathname: "/jobs/[id]", params: { id: booking.id } })}
      accessibilityRole="button"
      accessibilityLabel={[variant === "now" ? t("now.badge") : null, name, service, when, countdownText, status?.text]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint={t("openJobHint")}
    >
      {({ pressed }) => (
        <Card
          size="3"
          style={[
            // The job under way is the screen's featured block: solid brand green.
            onBrand ? { borderColor: colors.brandSurface, backgroundColor: colors.brandSurface } : null,
            pressed ? (onBrand ? { opacity: 0.9 } : { backgroundColor: colors.roles.neutral[3] }) : null,
          ]}
        >
          {countdownText ? (
            <View style={styles.countdown}>
              <Badge tone="success" icon="time-outline">{countdownText}</Badge>
            </View>
          ) : null}
          <View style={styles.row}>
            <Avatar name={name} uri={booking.customerPhotoUrl} size="4" decorative />
            <View style={styles.body}>
              <Text weight="semibold" style={fg}>
                {name}
              </Text>
              <Text size="2" color="muted" style={soft}>
                {service}
              </Text>
            </View>
            {variant === "now" && !stacked ? (
              <Badge size="1" tone={onBrand ? "onBrand" : "info"}>
                {t("now.badge")}
              </Badge>
            ) : null}
          </View>
          <View style={[styles.details, { borderTopColor: onBrand ? colors.onBrandSurfaceMuted : colors.border }]}>
            {when ? (
              <View style={styles.line}>
                <Icon name="calendar-outline" size={16} color={iconMuted} />
                <Text size="2" weight="semibold" style={[styles.flex, styles.time, fg]}>
                  {when}
                </Text>
              </View>
            ) : null}
            {address ? (
              <View style={styles.line}>
                <Icon name="location-outline" size={16} color={iconMuted} />
                <Text size="2" style={[styles.flex, fg]}>
                  {address}
                </Text>
              </View>
            ) : null}
            {status ? (
              <View style={styles.line}>
                <Icon name={status.icon} size={16} color={onBrand ? iconMuted : status.color} />
                <Text size="2" color={status.color === "muted" ? "muted" : status.color} style={[styles.flex, soft]}>
                  {status.text}
                </Text>
                <Icon name="chevron-forward" size={18} color={onBrand ? iconMuted : colors.roles.neutral[8]} />
              </View>
            ) : null}
          </View>
          {canCheckIn ? (
            <Button icon="log-in-outline" onPress={() => void checkIn()} loading={checkingIn} style={styles.checkIn}>
              {tWeb("checkIn")}
            </Button>
          ) : null}
        </Card>
      )}
    </Pressable>
  );
}

export function JobCardSkeleton() {
  return (
    <Card size="3">
      <View style={styles.row}>
        <Skeleton width={48} height={48} radius="medium" />
        <View style={styles.body}>
          <SkeletonText lines={2} lastLineWidth="50%" />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  time: { fontVariant: ["tabular-nums"] },
  countdown: { alignSelf: "flex-start", marginBottom: SPACE["3"] },
  checkIn: { marginTop: SPACE["4"] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["3"] },
  body: { flexGrow: 1, flexShrink: 1, flexBasis: 120, gap: 2 },
  flex: { flex: 1 },
  details: {
    gap: SPACE["2"],
    marginTop: SPACE["3"],
    paddingTop: SPACE["4"],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
});
