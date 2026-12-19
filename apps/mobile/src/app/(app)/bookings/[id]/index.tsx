import { Reschedule } from "@/features/bookings/reschedule";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ApiClientError } from "@welpco/api-client";
import {
  Avatar,
  Badge,
  BottomBar,
  Button,
  Callout,
  Card,
  EmptyState,
  Heading,
  IconButton,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  RatingStars,
  Screen,
  Skeleton,
  SkeletonText,
  SPACE,
  Text,
  useTheme,
  type CalloutTone,
} from "@welpco/ui-native";
import { VisitHeading } from "@/features/bookings/visit-heading";
import { canCancelBooking, canReportDisputeForBooking, canReviewBooking, isPastBooking } from "@welpco/domain";
import {
  canHaveDispute,
  useBooking,
  useBookingDispute,
  useBookingQuestions,
  useBookingReview,
} from "@/data/bookings";
import { buildAnswerRows, createQuestionCopy, formatServiceAddress } from "@/features/bookings/answers";
import { CancelSheet } from "@/features/bookings/cancel-sheet";
import { InfoCard } from "@/features/bookings/info-card";
import { AddToCalendar } from "@/features/bookings/add-to-calendar";
import { useBookingSeries } from "@/data/booking-series";
import { SeriesCard } from "@/features/bookings/series-card";
import { deviceTimeZone, showPastDate, timeZoneLabel } from "@/features/bookings/schedule";
import { useNow } from "@/features/jobs/use-now";
import { primaryAction } from "@/features/bookings/status";
import { buildTimeline, type TimelineKey } from "@/features/bookings/timeline";
import { TimelineList } from "@/features/bookings/timeline-list";
import { useApprovePayment } from "@/features/bookings/use-approve-payment";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useHoldLineCopy, useStatusCopy } from "@/features/bookings/use-status-copy";
import { ProblemReportSection } from "@/features/dispute/problem-report-section";
import { canFileNewDispute } from "@/features/dispute/status";
import { MessageRow } from "@/features/chat/message-row";
import { PersonActionsButton } from "@/features/safety/person-actions";
import { useTranslations } from "@/i18n";

const CALLOUT_TONE: Record<string, CalloutTone> = {
  neutral: "info",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "danger",
};

/** Booking detail: status and next step, who/when/where, price and hold, receipt, review, report, history. */
export default function BookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookingId = id ?? "";
  const expiry = useTranslations("mobile.bookings.expiry");
  const t = useTranslations("mobile.bookings.detail");
  const tShell = useTranslations("mobile.shell.common");
  const tWebDetail = useTranslations("dashboard.bookingsDetail");
  const router = useRouter();
  const { colors } = useTheme();
  const format = useBookingFormat();
  const now = useNow(30_000);
  const statusCopy = useStatusCopy(format);
  const holdCopy = useHoldLineCopy(format);
  const payments = useApprovePayment(bookingId);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [pulling, setPulling] = useState(false);

  const query = useBooking(bookingId, { poll: true });
  const booking = query.data;
  // List rows seed the screen; actions wait for the full detail.
  const ready = !!booking && !query.isPlaceholderData;
  const seriesId = ready ? booking.seriesId : undefined;
  const series = useBookingSeries(seriesId);
  const reviewsOpen = !!booking && canReviewBooking(booking.status);
  const review = useBookingReview(bookingId, ready && reviewsOpen);
  const dispute = useBookingDispute(bookingId, ready && canHaveDispute(booking?.status));
  const questions = useBookingQuestions(ready ? booking : undefined);
  const copy = useMemo(() => createQuestionCopy(format.locale), [format.locale]);

  const onRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await Promise.all([
        query.refetch(),
        seriesId ? series.refetch() : null,
        reviewsOpen ? review.refetch() : null,
        canHaveDispute(query.data?.status) ? dispute.refetch() : null,
      ]);
    } finally {
      setPulling(false);
    }
  }, [dispute, query, review, reviewsOpen, series, seriesId]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.navigate("/bookings");
  }, [router]);

  const topBar = (
    <View style={styles.topBar}>
      <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={goBack} />
    </View>
  );

  if (!booking) {
    if (query.isError) {
      const status = query.error instanceof ApiClientError ? query.error.statusCode : undefined;
      const missing = status === 403 || status === 404;
      return (
        <Screen header={topBar}>
          <EmptyState
            icon={missing ? "search-outline" : "cloud-offline-outline"}
            color={missing ? "neutral" : "danger"}
            title={missing ? t("notFoundTitle") : t("loadError")}
            message={missing ? t("notFoundMessage") : tShell("loadError")}
            actionLabel={missing ? t("backToBookings") : tShell("retry")}
            onAction={missing ? () => router.navigate("/bookings") : () => void query.refetch()}
          />
        </Screen>
      );
    }
    return (
      <Screen header={topBar}>
        <View style={styles.skeleton} accessibilityState={{ busy: true }}>
          <Skeleton width={96} height={22} radius="small" />
          <Skeleton width="80%" height={32} />
          <SkeletonText lines={2} />
          <Skeleton height={88} radius="large" />
          <Skeleton height={64} radius="large" />
          <Skeleton height={140} radius="large" />
        </View>
      </Screen>
    );
  }

  const name = format.welperName(booking);
  const service = format.serviceName(booking);
  const expired = booking.cancellationSource === "request_expired";
  const deadline = booking.status === "pending" && booking.requestExpiresAt
    ? format.instant(booking.requestExpiresAt, booking.timezoneName, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      })
    : null;
  const status = statusCopy(booking);
  const hold = holdCopy(booking);
  const price = format.customerPrice(booking);
  const zone = booking.timezoneName ?? null;
  const zoneDiffers = !!zone && zone !== deviceTimeZone();
  const at = (iso: string) => format.instant(iso, zone, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  const hasReview = review.isSuccess ? review.data !== null : undefined;
  const action = ready ? primaryAction(booking, reviewsOpen ? hasReview : false) : null;
  const report = dispute.data ?? null;
  const canReport =
    ready && canHaveDispute(booking.status) && canReportDisputeForBooking(booking) && dispute.isSuccess && canFileNewDispute(report);
  const canCancel = ready && canCancelBooking(booking.availableActions);
  const timeRange = format.timeRange(booking);
  const address = formatServiceAddress(booking.address);
  const answers = buildAnswerRows(booking.answers, questions, copy, tWebDetail("additionalDetail"));
  const timeline = buildTimeline(booking);
  const ended = isPastBooking(booking);

  const openReview = () => router.push({ pathname: "/bookings/[id]/review", params: { id: booking.id } });
  const openReport = () => router.push({ pathname: "/bookings/[id]/report", params: { id: booking.id } });
  const openWelper = () => router.push({ pathname: "/welper/[id]", params: { id: booking.welperId } });

  const footer =
    action === "approveHold" ? (
      <BottomBar>
        <Button onPress={payments.hold} loading={payments.busy}>
          {t("approveHold")}
        </Button>
      </BottomBar>
    ) : action === "approveExtraCharge" && booking.paymentClientSecret ? (
      <BottomBar>
        <Button onPress={() => void payments.extra(booking.paymentClientSecret ?? "")} loading={payments.busy}>
          {t("approveExtra")}
        </Button>
      </BottomBar>
    ) : action === "review" ? (
      <BottomBar>
        <Button onPress={openReview}>{t("leaveReview")}</Button>
      </BottomBar>
    ) : undefined;

  return (
    <Screen
      header={
        <View style={[styles.topBar, styles.topBarSplit]}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={goBack} />
          <PersonActionsButton userId={booking.welperId} name={name} bookingId={booking.id} variant="surface" />
        </View>
      }
      footer={footer}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.roles.primary[9]} />}
    >
      <Card tone="brand" size="4" style={styles.hero}>
        <VisitHeading status={expired ? expiry("expired") : format.statusLabel(booking.status)} offering={booking.offeringLabel} />
        <Heading size="6" color="onBrand" accessibilityRole="header">
          {service}
        </Heading>
        <Text color="onBrandMuted">{[format.date(booking), timeRange].filter(Boolean).join(" · ")}</Text>
        {price && (
          <View style={styles.summaryPrice}>
            <Text color="onBrandMuted">{price.label}</Text>
            <Text size="5" color="onBrand" weight="semibold" style={styles.amount}>{price.value}</Text>
          </View>
        )}
      </Card>

      {showPastDate(booking, now) ? <Badge tone="warning" icon="calendar-outline">{tShell("pastDate")}</Badge> : null}
      <Callout tone={CALLOUT_TONE[status.tone] ?? "info"} title={expired ? expiry("expired") : status.title} accessibilityLiveRegion="polite">
        {expired ? expiry("closed") : deadline ? expiry("customer", { when: deadline }) : status.body}
      </Callout>
      {ready && booking.reschedule && <Reschedule key={`move-${booking.id}`} booking={booking} move={booking.reschedule} />}

      {ready && <AddToCalendar key={booking.id} booking={booking} service={service} now={now} />}

      {series.data ? (
        <SeriesCard
          series={series.data}
          bookingId={booking.id}
          isWelper={false}
          otherName={name}
          onSkipVisit={canCancel ? () => setCancelOpen(true) : undefined}
          onOpenVisit={(visitId) => router.push({ pathname: "/bookings/[id]", params: { id: visitId } })}
        />
      ) : null}

      <ListSection>
        <ListItem
          leading={<Avatar name={name} uri={booking.welperPhotoUrl} size="4" decorative />}
          title={name}
          subtitle={t("welperRole")}
          onPress={openWelper}
          accessibilityHint={t("viewProfile")}
        />
        <MessageRow booking={booking} name={name} />
      </ListSection>

      <ListSection
        header={t("scheduleHeader")}
        footer={zoneDiffers ? t("timeZoneFooter", { zone: timeZoneLabel(zone, format.intlLocale) ?? zone }) : undefined}
        separatorInset={LIST_ICON_INSET}
      >
        <ListItem
          icon="calendar-outline"
          title={format.date(booking, "long")}
          accessibilityLabel={`${t("date")}, ${format.date(booking, "long")}`}
        />
        {timeRange ? (
          <ListItem icon="time-outline" title={timeRange} accessibilityLabel={`${t("time")}, ${timeRange}`} />
        ) : null}
        {booking.durationMinutes ? (
          <ListItem
            icon="hourglass-outline"
            title={format.duration(booking.durationMinutes)}
            accessibilityLabel={`${t("duration")}, ${format.duration(booking.durationMinutes)}`}
          />
        ) : null}
      </ListSection>

      {address.line1 || address.line2 ? (
        <ListSection header={t("addressHeader")} separatorInset={LIST_ICON_INSET}>
          <ListItem
            icon="location-outline"
            title={address.line1 ?? address.line2 ?? ""}
            subtitle={address.line1 ? (address.line2 ?? undefined) : undefined}
          />
        </ListSection>
      ) : null}

      <InfoCard
        header={t("answersHeader")}
        rows={answers.map((row) => ({ key: row.key, label: row.label, value: row.value }))}
      />
      {booking.notes?.trim() ? (
        <InfoCard header={t("notesHeader")} rows={[{ key: "notes", value: booking.notes.trim() }]} />
      ) : null}

      <ListSection
        header={t("priceHeader")}
        footer={[hold, price?.kind === "estimate" ? t("estimatedFooter") : null].filter(Boolean).join(" ") || undefined}
      >
        {booking.hourlyRate != null ? (
          <ListItem title={t("hourlyRate")} value={t("ratePerHour", { rate: format.money(booking.hourlyRate) })} />
        ) : null}
        {booking.promo ? (
          <ListItem
            title={t("promo")}
            value={t("promoValue", { code: booking.promo.code, percentage: booking.promo.percentage })}
          />
        ) : null}
        {booking.serviceReceipt && price?.kind === "receipt" ? (
          <ListItem
            icon="receipt-outline"
            iconColor="success"
            title={t("receiptRow")}
            subtitle={t("receiptTotal", { amount: price.value })}
            onPress={() => router.push({ pathname: "/bookings/[id]/receipt", params: { id: booking.id } })}
          />
        ) : price ? (
          <ListItem
            title={price.label}
            trailing={<Text weight="semibold" style={styles.amount}>{price.value}</Text>}
            accessibilityLabel={`${price.label}, ${price.value}`}
          />
        ) : null}
      </ListSection>

      {reviewsOpen && review.isSuccess ? (
        review.data ? (
          <ListSection header={t("reviewHeader")}>
            <ListItem
              leading={
                <RatingStars
                  value={review.data.rating}
                  accessibilityLabel={t("ratingLabel", { rating: review.data.rating })}
                />
              }
              title={review.data.comment?.trim() || t("ratingLabel", { rating: review.data.rating })}
              value={t("editReview")}
              accessibilityLabel={[t("ratingLabel", { rating: review.data.rating }), review.data.comment?.trim(), t("editReview")]
                .filter(Boolean)
                .join(", ")}
              onPress={openReview}
            />
          </ListSection>
        ) : action !== "review" ? (
          <ListSection separatorInset={LIST_ICON_INSET}>
            <ListItem
              icon="star-outline"
              iconColor="warning"
              title={t("leaveReview")}
              subtitle={t("leaveReviewHint", { name })}
              onPress={openReview}
            />
          </ListSection>
        ) : null
      ) : null}

      {report && report.status !== "withdrawn" ? (
        <ProblemReportSection
          report={report}
          formatAt={at}
          onOpen={() => router.push({ pathname: "/bookings/[id]/problem", params: { id: booking.id } })}
          onAnswer={() => router.push({ pathname: "/bookings/[id]/answer", params: { id: booking.id } })}
        />
      ) : null}
      {canReport ? (
        <ListSection separatorInset={LIST_ICON_INSET}>
          <ListItem
            icon="flag-outline"
            iconColor="warning"
            title={t("reportProblem")}
            subtitle={t("reportProblemHint")}
            onPress={openReport}
          />
        </ListSection>
      ) : null}

      {booking.cancellationReason && booking.cancellationSource !== "payment_authorization_deadline" ? (
        <Callout tone="danger" title={t("cancelReason")}>
          {booking.cancellationReason}
        </Callout>
      ) : null}
      {booking.declineReason ? (
        <Callout tone="danger" title={t("declineReason")}>
          {booking.declineReason}
        </Callout>
      ) : null}

      <View style={styles.section}>
        <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.sectionHeader}>
          {t("historyHeader")}
        </Text>
        <TimelineList
          events={timeline}
          label={(key: TimelineKey) => expired && key === "cancelled" ? expiry("expired") : t(`timeline.${key}`)}
          formatAt={at}
        />
      </View>

      {canCancel || ended ? (
        <ListSection header={t("manageHeader")} separatorInset={LIST_ICON_INSET}>
          {ended ? (
            booking.status === "declined" || booking.status === "cancelled" ? (
              <ListItem icon="search-outline" title={t("findAnother")} onPress={() => router.navigate("/explore")} />
            ) : (
              <ListItem icon="repeat-outline" title={t("bookAgain", { name })} onPress={openWelper} />
            )
          ) : null}
          {canCancel ? (
            <ListItem
              icon="close-circle-outline"
              iconColor="danger"
              title={t("cancelBooking")}
              destructive
              onPress={() => setCancelOpen(true)}
            />
          ) : null}
        </ListSection>
      ) : null}

      {canCancel ? (
        <CancelSheet booking={booking} welperName={name} visible={cancelOpen} onClose={() => setCancelOpen(false)} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  topBarSplit: { justifyContent: "space-between" },
  skeleton: { gap: SPACE["4"] },
  summaryPrice: { alignSelf: "stretch", flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"], marginTop: SPACE["1"] },
  hero: { gap: SPACE["2"], alignItems: "flex-start" },
  amount: { fontVariant: ["tabular-nums"] },
  section: { gap: SPACE["2"] },
  sectionHeader: { paddingHorizontal: SPACE["4"] },
});
