import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { canReportDisputeForBooking, canReviewBooking } from "@welpco/domain";
import {
  Avatar,
  Button,
  Card,
  Divider,
  EmptyState,
  Heading,
  Icon,
  IconButton,
  ListItem,
  ListSection,
  RADIUS,
  Screen,
  Skeleton,
  SPACE,
  Stat,
  Text,
  DURATION,
  useReducedMotion,
  useTheme,
} from "@welpco/ui-native";
import { canHaveDispute, useBooking, useBookingDispute, useBookingReview } from "@/data/bookings";
import { formatServiceAddress } from "@/features/bookings/answers";
import { canFileNewDispute } from "@/features/dispute/status";
import { PhotoViewer } from "@/features/bookings/photo-viewer";
import { formatDiscount, formatTaxRate, receiptBreakdown } from "@/features/bookings/receipt";
import { needsExtraChargeApproval } from "@/features/bookings/status";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";

const THUMB = 96;

/** Native service receipt (D8), built from the booking's `serviceReceipt`. */
export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTranslations("mobile.bookings.receipt");
  const support = useTranslations("dashboard.customerSupport");
  const tDetail = useTranslations("mobile.bookings.detail");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const format = useBookingFormat();
  const query = useBooking(id);
  const booking = query.data;
  const receipt = booking?.serviceReceipt ?? null;
  const reviewsOpen = !!booking && canReviewBooking(booking.status);
  const review = useBookingReview(id ?? "", !!receipt && reviewsOpen);
  const disputable = !!booking && canHaveDispute(booking.status);
  const dispute = useBookingDispute(id ?? "", !!receipt && disputable);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const breakdown = useMemo(() => (receipt ? receiptBreakdown(receipt) : null), [receipt]);
  const photos = useMemo(
    () => (receipt?.evidenceFiles ?? []).map((f) => f.signedUrl).filter((u): u is string => !!u),
    [receipt],
  );

  const topBar = (
    <View style={styles.topBar}>
      <IconButton icon="chevron-back" variant="surface" accessibilityLabel={tShell("back")} onPress={() => router.back()} />
    </View>
  );

  if (!booking) {
    return (
      <Screen header={topBar}>
        {query.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            color="danger"
            title={tShell("loadError")}
            actionLabel={tShell("retry")}
            onAction={() => void query.refetch()}
          />
        ) : (
          <View style={styles.skeleton}>
            <Skeleton width="50%" height={32} />
            <Skeleton height={120} radius="large" />
            <Skeleton height={200} radius="large" />
          </View>
        )}
      </Screen>
    );
  }

  if (!receipt || !breakdown) {
    return (
      <Screen header={topBar}>
        <EmptyState icon="receipt-outline" title={t("unavailableTitle")} message={t("unavailableMessage")} />
      </Screen>
    );
  }

  const zone = booking.timezoneName ?? null;
  const when = (iso: string) =>
    format.instant(iso, zone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const name = format.welperName(booking);
  const scheduled = [format.date(booking, "long"), format.timeRange(booking)].filter(Boolean).join(" · ");
  const address = formatServiceAddress(booking.address);
  const addressText = [address.line1, address.line2].filter(Boolean).join(", ");
  const canReview = reviewsOpen && review.isSuccess && review.data === null;
  const canReport =
    disputable && canReportDisputeForBooking(booking) && dispute.isSuccess && canFileNewDispute(dispute.data ?? null);
  const paymentNote =
    needsExtraChargeApproval(booking)
      ? t("extraNeeded")
      : booking.paymentPhase === "captured"
        ? t("captured")
        : booking.paymentPhase === "authorized"
          ? booking.captureEligibleAt
            ? t("authorizedUntil", { date: when(booking.captureEligibleAt) })
            : t("authorized")
          : null;

  return (
    <Screen header={topBar}>
      <View style={styles.hero}>
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        <Card
          tone="brand"
          size="4"
          style={styles.totalCard}
          accessible
          accessibilityLabel={`${t("total")}, ${format.moneyCents(breakdown.totalCents)}${paymentNote ? `. ${paymentNote}` : ""}`}
        >
          <View style={styles.totalLabel}>
            <Icon name="receipt-outline" size={20} color="onBrandMuted" />
            <Text size="2" weight="semibold" color="onBrandMuted" style={styles.flex}>
              {t("total")}
            </Text>
          </View>
          <Text size="7" weight="semibold" color="onBrand" style={styles.tabular}>
            {format.moneyCents(breakdown.totalCents)}
          </Text>
          {paymentNote ? (
            <View style={[styles.note, { borderTopColor: colors.onBrandSurfaceMuted }]}>
              <Icon
                name={needsExtraChargeApproval(booking) ? "alert-circle" : "shield-checkmark-outline"}
                size={16}
                color={colors.onBrandSurface}
              />
              <Text size="2" color="onBrandMuted" style={styles.flex}>
                {paymentNote}
              </Text>
            </View>
          ) : null}
        </Card>
      </View>

      <ListSection>
        <ListItem
          leading={<Avatar name={name} uri={booking.welperPhotoUrl} size="3" decorative />}
          title={format.serviceName(booking)}
          subtitle={name}
        />
        {scheduled ? <ListItem icon="calendar-outline" title={t("scheduled")} subtitle={scheduled} /> : null}
        {addressText ? (
          <ListItem icon="location-outline" title={tDetail("addressHeader")} subtitle={addressText} subtitleLines={3} />
        ) : null}
      </ListSection>

      <ListSection header={t("billedHeader")}>
        <ListItem title={t("checkIn")} value={when(receipt.billingCheckInAt)} />
        <ListItem title={t("checkOut")} value={when(receipt.billingCheckOutAt)} />
        <ListItem title={t("billedDuration")} value={format.duration(breakdown.billedMinutes)} />
        <ListItem title={t("hourlyRate")} value={format.money(receipt.hourlyRate)} />
      </ListSection>

      <ListSection header={t("summaryHeader")}>
        <View style={styles.summary}>
          {breakdown.hasDiscount ? (
            <>
              <Stat layout="inline" label={t("originalSubtotal")} value={format.moneyCents(breakdown.originalSubtotalCents)} />
              <Stat
                layout="inline"
                label={booking.promo ? t("discountWithCode", { code: booking.promo.code }) : t("discount")}
                value={formatDiscount(breakdown.discountCents, format.locale)}
                valueColor="success"
              />
            </>
          ) : null}
          <Stat layout="inline" label={t("subtotal")} value={format.moneyCents(breakdown.subtotalCents)} />
          <Stat
            layout="inline"
            label={t("tax", { rate: formatTaxRate(receipt.taxRateBps, format.locale) })}
            value={format.moneyCents(breakdown.taxCents)}
          />
          <Divider />
          <Stat layout="inline" emphasis valueColor="primary" label={t("total")} value={format.moneyCents(breakdown.totalCents)} />
        </View>
      </ListSection>

      {photos.length > 0 ? (
        <View style={styles.section}>
          <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.sectionHeader}>
            {t("photosHeader")}
          </Text>
          <View style={styles.grid}>
            {photos.map((uri, index) => (
              <Pressable
                key={uri}
                onPress={() => setViewerIndex(index)}
                accessibilityRole="imagebutton"
                accessibilityLabel={t("photoLabel", { index: index + 1, count: photos.length })}
                style={({ pressed }) => [
                  styles.thumb,
                  { borderColor: colors.border, backgroundColor: colors.roles.neutral[4], opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={reduced ? 0 : DURATION.fast} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {receipt.notes?.trim() ? (
        <ListSection header={t("notesHeader")}>
          <View style={styles.summary}>
            <Text selectable>{receipt.notes.trim()}</Text>
          </View>
        </ListSection>
      ) : null}

      {canReview || canReport ? (
        <View style={styles.actions}>
          {canReview ? (
            <Button
              icon="star-outline"
              onPress={() => router.push({ pathname: "/bookings/[id]/review", params: { id: booking.id } })}
            >
              {tDetail("leaveReview")}
            </Button>
          ) : null}
          {canReport ? (
            <Button
              variant="outline"
              color="neutral"
              icon="alert-circle-outline"
              onPress={() => router.push({ pathname: "/bookings/[id]/report", params: { id: booking.id } })}
            >
              {tDetail("reportProblem")}
            </Button>
          ) : null}
        </View>
      ) : (
        <Button variant="outline" icon="chatbubbles-outline" onPress={() => router.push("/account/support")}>
          {support("title")}
        </Button>
      )}
      <Text size="1" color="muted" align="center">
        {t("secure")}
      </Text>

      <PhotoViewer uris={photos} index={viewerIndex} onClose={() => setViewerIndex(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  skeleton: { gap: SPACE["4"] },
  hero: { gap: SPACE["3"] },
  totalLabel: { flexDirection: "row", gap: SPACE["2"], alignItems: "center" },
  totalCard: { gap: SPACE["3"] },
  tabular: { fontVariant: ["tabular-nums"] },
  note: { paddingTop: SPACE["3"], borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"], marginTop: SPACE["2"] },
  flex: { flex: 1 },
  actions: { gap: SPACE["3"] },
  summary: { padding: SPACE["4"], gap: SPACE["3"] },
  section: { gap: SPACE["2"] },
  sectionHeader: { paddingHorizontal: SPACE["4"] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  thumb: { width: THUMB, height: THUMB, borderRadius: RADIUS.large, overflow: "hidden", borderWidth: 1 },
});
