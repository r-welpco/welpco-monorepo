import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Avatar, Badge, Icon, CARD_SHADOW, RADIUS, Skeleton, SPACE, Text, useTheme } from "@welpco/ui-native";
import { showPastDate } from "@/features/bookings/schedule";
import { useTranslations } from "@/i18n";
import type { JobFormat } from "./use-job-format";

export interface JobRowProps {
  booking: BookingItem;
  format: JobFormat;
  onPress: (booking: BookingItem) => void;
  /** Extra line under the date, e.g. "Check-in open" or "Started 9:00 a.m.". */
  note?: string | null;
  /** Highlights the in-progress job pinned on top. */
  highlight?: boolean;
}

/** One job in the Jobs tab: customer, service, when, status, and earnings once paid. */
export const JobRow = memo(function JobRow({ booking, format, onPress, note, highlight = false }: JobRowProps) {
  const { colors, scheme } = useTheme();
  const expiry = useTranslations("mobile.bookings.expiry");
  const t = useTranslations("mobile.jobs.list");
  const common = useTranslations("mobile.shell.common");
  const pastDate = showPastDate(booking) ? common("pastDate") : null;
  const name = format.customerName(booking);
  const service = format.serviceName(booking);
  const when = format.when(booking);
  const status = booking.cancellationSource === "request_expired" ? expiry("expired") : format.statusLabel(booking.status, true);
  const earned =
    booking.welperEarningsCents != null && booking.welperEarningsCents > 0
      ? t("earned", { amount: format.moneyCents(booking.welperEarningsCents) })
      : null;

  return (
    <Pressable
      onPress={() => onPress(booking)}
      accessibilityRole="button"
      accessibilityLabel={[service, name, when, pastDate, note, status, earned].filter(Boolean).join(", ")}
      accessibilityHint={t("rowHint")}
      unstable_pressDelay={60}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.roles.neutral[3] : highlight ? colors.roles.primary[3] : colors.surface,
          borderColor: highlight ? colors.roles.primary[9] : colors.border,
        },
        scheme === "light" ? styles.raised : null,
      ]}
    >
      <Avatar name={name} uri={booking.customerPhotoUrl} size="4" decorative />
      <View style={styles.body}>
        <Text weight="semibold" numberOfLines={2}>
          {service}
        </Text>
        <Text size="2" color="muted" numberOfLines={1}>
          {booking.seriesId ? `${name} · ${t("repeats")}` : name}
        </Text>
        {pastDate ? <Badge tone="warning" icon="calendar-outline" size="1">{pastDate}</Badge> : null}
        <View style={styles.when}>
          <Icon name="calendar-outline" size={14} color="muted" />
          <Text size="2" color="muted" style={styles.flex}>
            {when}
          </Text>
        </View>
        {note ? (
          <Text size="2" weight="medium" color="primary">
            {note}
          </Text>
        ) : null}
        <View style={styles.footer}>
          <Badge tone={format.statusTone(booking.status)} size="1">
            {status}
          </Badge>
          {earned ? (
            <Text size="2" weight="semibold" color="primary" style={styles.amount}>
              {earned}
            </Text>
          ) : null}
        </View>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.roles.neutral[8]} style={styles.chevron} />
    </Pressable>
  );
});

export function JobRowSkeleton() {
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
  body: { flex: 1, gap: SPACE["2"] },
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
  amount: { letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
  chevron: { alignSelf: "center" },
});
