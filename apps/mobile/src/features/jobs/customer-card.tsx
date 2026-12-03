import { StyleSheet, View } from "react-native";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Avatar, Divider, RADIUS, RatingStars, Skeleton, SPACE, Stat, Text, useTheme } from "@welpco/ui-native";
import { useCustomerSummary } from "@/data/jobs";
import { useTranslations } from "@/i18n";
import type { JobFormat } from "./use-job-format";

/**
 * Who the customer is: photo, first name, and the trust card from
 * `/profiles/customer/:id/summary` (rating, completed bookings, member since).
 * The summary is best effort; the card still shows the name without it.
 */
export function CustomerCard({ booking, format }: { booking: BookingItem; format: JobFormat }) {
  const t = useTranslations("mobile.jobs.customer");
  const tPreview = useTranslations("dashboard.customerPreview");
  const { colors, scheme } = useTheme();
  const summary = useCustomerSummary(booking.customerId);
  const name = format.customerName(booking);
  const data = summary.data;

  const rating = data?.averageRating != null && data.reviewCount > 0 ? data.averageRating : null;
  const ratingLine =
    rating != null
      ? tPreview("ratingLine", { rating: rating.toLocaleString(format.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), count: data?.reviewCount ?? 0 })
      : data
        ? tPreview("noReviews")
        : null;
  const memberSince = data?.memberSince
    ? format.instant(data.memberSince, null, { month: "long", year: "numeric" })
    : null;

  return (
    <View style={styles.section}>
      <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.header}>
        {t("header")}
      </Text>
      <View
        style={[
          styles.box,
          { backgroundColor: colors.surface, borderColor: colors.border },
          scheme === "light" ? styles.raised : null,
        ]}
      >
        <View style={styles.who} accessible accessibilityLabel={[name, ratingLine].filter(Boolean).join(", ")}>
          <Avatar name={name} uri={booking.customerPhotoUrl ?? data?.photoUrl} size="5" decorative />
          <View style={styles.flex}>
            <Text size="4" weight="semibold">
              {name}
            </Text>
            {summary.isPending ? (
              <Skeleton width={140} height={14} />
            ) : ratingLine ? (
              <View style={styles.ratingRow}>
                {rating != null ? <RatingStars value={rating} size={14} accessibilityLabel={ratingLine} /> : null}
                <Text size="2" color="muted" style={styles.flex}>
                  {ratingLine}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        {data ? (
          <>
            <Divider />
            <View style={styles.stats}>
              <Stat
                label={tPreview("completedBookings")}
                value={data.completedBookingsCount.toLocaleString(format.intlLocale)}
                style={styles.stat}
              />
              {memberSince ? <Stat label={tPreview("memberSince")} value={memberSince} style={styles.stat} /> : null}
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["2"] },
  header: { paddingHorizontal: SPACE["4"] },
  box: { borderRadius: RADIUS.large, borderWidth: 1, overflow: "hidden" },
  raised: { boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06)" },
  who: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], padding: SPACE["4"] },
  flex: { flex: 1 },
  ratingRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"], marginTop: 2 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["4"], padding: SPACE["4"] },
  stat: { flexGrow: 1, flexBasis: 120 },
});
