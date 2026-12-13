import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { canMessageBookingParticipant } from "@welpco/domain";
import { Avatar, Badge, Button, Icon, CARD_SHADOW, RADIUS, Skeleton, SPACE, Text, useTheme } from "@welpco/ui-native";
import { showPastDate } from "@/features/bookings/schedule";
import { useTranslations } from "@/i18n";
import type { BookingFormat } from "./use-booking-format";

export interface BookingRowProps {
  booking: BookingItem;
  format: BookingFormat;
  onPress: (booking: BookingItem) => void;
  /** "Today", "In 6 days": shown beside the status on upcoming bookings. */
  countdown?: string | null;
  /** With it, the row gets Message and Details buttons (upcoming bookings). */
  onMessage?: (booking: BookingItem) => void;
}

/** One booking in the tab: who, what, when, status and price. Grows with Dynamic Type. */
export const BookingRow = memo(function BookingRow({ booking, format, onPress, countdown, onMessage }: BookingRowProps) {
  const { colors, scheme } = useTheme();
  const t = useTranslations("mobile.bookings.list");
  const common = useTranslations("mobile.shell.common");
  const pastDate = showPastDate(booking) ? common("pastDate") : null;
  const name = format.welperName(booking);
  const service = format.serviceName(booking);
  const when = [format.date(booking), format.timeRange(booking)].filter(Boolean).join(" · ");
  const status = format.statusLabel(booking.status);
  const price = booking.totalPrice != null && booking.totalPrice > 0 ? format.money(booking.totalPrice) : null;
  const canMessage = !!onMessage && canMessageBookingParticipant(booking);

  return (
    <Pressable
      onPress={() => onPress(booking)}
      accessibilityRole="button"
      accessibilityLabel={[service, name, when, pastDate, countdown, status, price].filter(Boolean).join(", ")}
      accessibilityHint={t("rowHint")}
      accessibilityActions={canMessage ? [{ name: "message", label: t("message") }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "message") onMessage?.(booking);
      }}
      unstable_pressDelay={60}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.roles.neutral[3] : colors.surface,
          borderColor: colors.border,
        },
        scheme === "light" ? styles.raised : null,
      ]}
    >
      <Avatar name={name} uri={booking.welperPhotoUrl} size="4" decorative />
      <View style={styles.body}>
        <Text size="4" weight="semibold" numberOfLines={2}>
          {service}
        </Text>
        <Text size="2" color="muted" numberOfLines={1}>
          {booking.seriesId ? `${name} · ${t("repeats")}` : name}
        </Text>
        {pastDate ? <Badge tone="warning" icon="calendar-outline" size="1">{pastDate}</Badge> : null}
        <View style={styles.when}>
          <Icon name="calendar-outline" size={14} color="muted" />
          <Text size="2" weight="medium" style={styles.flex}>
            {when}
          </Text>
        </View>
        <View style={styles.footer}>
          <View style={styles.status}>
            <Badge tone={format.statusTone(booking.status)} size="1">
              {status}
            </Badge>
            {countdown ? (
              <Text size="2" weight="medium" color="primary">
                {countdown}
              </Text>
            ) : null}
          </View>
          {price ? (
            <Text size="4" weight="semibold" color="primary" style={styles.price}>
              {price}
            </Text>
          ) : null}
        </View>
        {onMessage ? (
          <View style={styles.actions}>
            {canMessage ? (
              <Button size="2" variant="soft" icon="chatbubble-outline" style={styles.action} onPress={() => onMessage(booking)}>
                {t("message")}
              </Button>
            ) : null}
            <Button size="2" variant="outline" color="neutral" style={styles.action} onPress={() => onPress(booking)}>
              {t("details")}
            </Button>
          </View>
        ) : null}
      </View>
      {onMessage ? null : (
        <Icon name="chevron-forward" size={18} color={colors.roles.neutral[8]} style={styles.chevron} />
      )}
    </Pressable>
  );
});

/** Placeholder with the row's shape while the first page loads. */
export function BookingRowSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Skeleton width={48} height={48} radius="full" />
      <View style={styles.body}>
        <Skeleton width="70%" height={18} />
        <Skeleton width="40%" height={14} />
        <Skeleton width="55%" height={14} />
        <Skeleton width={84} height={20} radius="small" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACE["3"],
    padding: SPACE["4"],
    borderRadius: RADIUS.large,
    borderWidth: 1,
  },
  raised: { boxShadow: CARD_SHADOW },
  body: { flex: 1, gap: SPACE["1"] },
  when: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] },
  flex: { flex: 1 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACE["2"],
    marginTop: SPACE["1"],
  },
  status: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"] },
  action: { flexGrow: 1, flexBasis: 108, minHeight: 44 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"], marginTop: SPACE["3"] },
  price: { fontVariant: ["tabular-nums"] },
  chevron: { alignSelf: "center" },
});
