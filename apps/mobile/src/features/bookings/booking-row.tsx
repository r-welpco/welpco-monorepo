import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Avatar, Badge, Icon, RADIUS, Skeleton, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import type { BookingFormat } from "./use-booking-format";

export interface BookingRowProps {
  booking: BookingItem;
  format: BookingFormat;
  onPress: (booking: BookingItem) => void;
}

/** One booking in the tab: who, what, when, status and price. Grows with Dynamic Type. */
export const BookingRow = memo(function BookingRow({ booking, format, onPress }: BookingRowProps) {
  const { colors, scheme } = useTheme();
  const t = useTranslations("mobile.bookings.list");
  const name = format.welperName(booking);
  const service = format.serviceName(booking);
  const when = [format.date(booking), format.timeRange(booking)].filter(Boolean).join(" · ");
  const status = format.statusLabel(booking.status);
  const price = booking.totalPrice != null && booking.totalPrice > 0 ? format.money(booking.totalPrice) : null;

  return (
    <Pressable
      onPress={() => onPress(booking)}
      accessibilityRole="button"
      accessibilityLabel={[service, name, when, status, price].filter(Boolean).join(", ")}
      accessibilityHint={t("rowHint")}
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
        <Text weight="semibold" numberOfLines={2}>
          {service}
        </Text>
        <Text size="2" color="muted" numberOfLines={1}>
          {name}
        </Text>
        <View style={styles.when}>
          <Icon name="calendar-outline" size={14} color="muted" />
          <Text size="2" color="muted" style={styles.flex}>
            {when}
          </Text>
        </View>
        <View style={styles.footer}>
          <Badge tone={format.statusTone(booking.status)} size="1">
            {status}
          </Badge>
          {price ? (
            <Text size="2" weight="semibold" color="primary" style={styles.price}>
              {price}
            </Text>
          ) : null}
        </View>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.roles.neutral[8]} style={styles.chevron} />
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
    borderRadius: 20,
    borderWidth: 1,
  },
  raised: { boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06)" },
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
  price: { fontVariant: ["tabular-nums"] },
  chevron: { alignSelf: "center" },
});
