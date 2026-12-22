import { Reschedule } from "@/features/bookings/reschedule";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { ApiClientError } from "@welpco/api-client";
import {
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
  Screen,
  Skeleton,
  SkeletonText,
  SPACE,
  Text,
  useTheme,
  useToast,
  type CalloutTone,
} from "@welpco/ui-native";
import { canHaveDispute, useBookingDispute, useBookingQuestions } from "@/data/bookings";
import { useJob } from "@/data/jobs";
import { buildAnswerRows, createQuestionCopy, formatServiceAddress } from "@/features/bookings/answers";
import { InfoCard } from "@/features/bookings/info-card";
import { receiptBreakdown } from "@/features/bookings/receipt";
import { AddToCalendar } from "@/features/bookings/add-to-calendar";
import { useBookingSeries } from "@/data/booking-series";
import { SeriesCard } from "@/features/bookings/series-card";
import { jobSummary, useRequestAmount } from "@/features/jobs/use-job-format";
import { deviceTimeZone, timeZoneLabel } from "@/features/bookings/schedule";
import { buildTimeline, type TimelineKey } from "@/features/bookings/timeline";
import { TimelineList } from "@/features/bookings/timeline-list";
import { ProblemReportSection } from "@/features/dispute/problem-report-section";
import { CancelJobSheet } from "@/features/jobs/cancel-job-sheet";
import { checkInOpensAt } from "@/features/jobs/check-in";
import { bookingWindowEnded, canMessageBookingParticipant, requestStarted } from "@welpco/domain";
import { MessageRow } from "@/features/chat/message-row";
import { PersonActionsButton } from "@/features/safety/person-actions";
import { CustomerCard } from "@/features/jobs/customer-card";
import { DeclineSheet } from "@/features/jobs/decline-sheet";
import { useCheckIn } from "@/features/jobs/use-check-in";
import { openInMaps } from "@/features/jobs/maps";
import { RespondNoticeBanner } from "@/features/jobs/respond-notice";
import { useCheckInCopy, useJobFormat, useJobStepCopy } from "@/features/jobs/use-job-format";
import { useNow } from "@/features/jobs/use-now";
import { useRespondToRequest } from "@/features/jobs/use-respond";
import { useTranslations } from "@/i18n";

const CALLOUT_TONE: Record<string, CalloutTone> = {
  neutral: "info",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "danger",
};

/**
 * Job detail (Welper): status and next step, the customer, when and where,
 * their answers, money, receipt and history, with one contextual primary
 * action in the bottom bar (accept, check in, finish).
 */
export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookingId = id ?? "";
  const expiry = useTranslations("mobile.bookings.expiry");
  const t = useTranslations("mobile.jobs.detail");
  const tWeb = useTranslations("dashboard.bookingsDetail");
  const requests = useTranslations("mobile.jobs.requests");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const toast = useToast();
  const format = useJobFormat();
  const requestAmount = useRequestAmount(format);
  const stepCopy = useJobStepCopy(format);
  const checkInCopy = useCheckInCopy(format);
  const focused = useIsFocused();
  const [pulling, setPulling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);

  const query = useJob(bookingId, { poll: focused });
  const booking = query.data;
  // List rows seed the screen; actions wait for the full detail.
  const ready = !!booking && !query.isPlaceholderData;
  const seriesId = ready ? booking.seriesId : undefined;
  const series = useBookingSeries(seriesId);
  const questions = useBookingQuestions(ready ? booking : undefined);
  const dispute = useBookingDispute(bookingId, ready && canHaveDispute(booking?.status));
  const report = dispute.data ?? null;
  const copy = useMemo(() => createQuestionCopy(format.locale), [format.locale]);
  const respond = useRespondToRequest();
  const { checkIn: handleCheckIn, checkingIn } = useCheckIn(bookingId, {
    summary: booking ? jobSummary(booking, format) : undefined,
    onTooEarly: () => void query.refetch(),
  });

  // Tick while accepted so the check-in button flips live (and exactly when the window opens).
  const now = useNow(15_000, focused && (booking?.status === "accepted" || booking?.status === "pending"), booking ? checkInOpensAt(booking) : null);

  const onRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await Promise.all([query.refetch(), seriesId ? series.refetch() : null]);
    } finally {
      setPulling(false);
    }
  }, [query, series, seriesId]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.navigate("/jobs");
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
            actionLabel={missing ? t("backToJobs") : tShell("retry")}
            onAction={missing ? () => router.navigate("/jobs") : () => void query.refetch()}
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
          <Skeleton height={120} radius="large" />
          <Skeleton height={88} radius="large" />
          <Skeleton height={140} radius="large" />
        </View>
      </Screen>
    );
  }

  const name = format.customerName(booking);
  const service = format.serviceName(booking);
  const amount = booking.status === "pending" || booking.status === "accepted" || booking.status === "in_progress"
    ? requestAmount(booking)
    : null;
  const expired = booking.cancellationSource === "request_expired";
  const deadline = booking.status === "pending" && booking.requestExpiresAt
    ? format.instant(booking.requestExpiresAt, booking.timezoneName, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      })
    : null;
  const step = stepCopy(booking, now);
  const checkInHint = checkInCopy(booking, now);
  const zone = booking.timezoneName ?? null;
  const zoneDiffers = !!zone && zone !== deviceTimeZone();
  const at = (iso: string) => format.instant(iso, zone, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const timeRange = format.timeRange(booking);
  const address = formatServiceAddress(booking.address);
  const fullAddress = [address.line1, address.line2].filter(Boolean).join(", ");
  const answers = buildAnswerRows(booking.answers, questions, copy, tWeb("additionalDetail"));
  const timeline = buildTimeline(booking);
  const receipt = booking.serviceReceipt ? receiptBreakdown(booking.serviceReceipt) : null;
  const actions = booking.availableActions ?? [];
  const canCancel = ready && actions.includes("cancel");
  const earned = booking.welperEarningsCents != null && booking.welperEarningsCents > 0 ? booking.welperEarningsCents : null;
  const moneyFooter =
    booking.status === "payment_released"
      ? tWeb("paymentReleasedPayoutNote")
      : earned !== null
        ? t("earnedFooter")
        : booking.status === "pending" || booking.status === "accepted" || booking.status === "in_progress"
          ? t("estimateFooter")
          : undefined;

  const openFinish = () => router.push({ pathname: "/jobs/[id]/finish", params: { id: booking.id } });
  // Directions only help while the job is still ahead or under way.
  const canGetDirections =
    booking.status === "pending" || booking.status === "accepted" || booking.status === "in_progress";
  const openMaps = async () => {
    if (!(await openInMaps(fullAddress))) toast.show({ message: t("mapsFailed"), tone: "danger" });
  };

  let footer: ReactNode;
  if (ready && booking.status === "pending") {
    footer = (
      <BottomBar row>
        <Button
          variant="outline"
          color="neutral"
          onPress={() => setDeclineOpen(true)}
          disabled={respond.acceptingId !== null}
        >
          {t("decline")}
        </Button>
        {requestStarted(booking, now) ? null : (
          <Button onPress={() => void respond.accept(booking)} loading={respond.acceptingId === booking.id}>
            {t("accept")}
          </Button>
        )}
      </BottomBar>
    );
  } else if (ready && booking.status === "accepted" && checkInHint) {
    footer = (
      <BottomBar summary={checkInHint.open ? undefined : checkInHint.text}>
        <Button
          onPress={handleCheckIn}
          loading={checkingIn}
          disabled={!checkInHint.open}
          accessibilityHint={checkInHint.open ? t("checkInHint") : checkInHint.text}
        >
          {tWeb("checkIn")}
        </Button>
      </BottomBar>
    );
  } else if (ready && booking.status === "in_progress" && actions.includes("check-out")) {
    footer = (
      <BottomBar>
        <Button onPress={openFinish} accessibilityHint={t("finishHint")}>
          {t("finishJob")}
        </Button>
      </BottomBar>
    );
  }

  return (
    <Screen
      header={
        <View style={[styles.topBar, styles.topBarSplit]}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={goBack} />
          <PersonActionsButton userId={booking.customerId} name={name} bookingId={booking.id} variant="surface" />
        </View>
      }
      footer={footer}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.roles.primary[9]} />}
    >
      <Card tone="brand" size="4" style={styles.hero}>
        <Badge tone="onBrand">{expired ? expiry("expired") : format.statusLabel(booking.status, true)}</Badge>
        <Heading size="7" color="onBrand" accessibilityRole="header">
          {service}
        </Heading>
        <Text weight="medium" color="onBrandMuted" style={styles.amount}>{format.when(booking)}</Text>
        {bookingWindowEnded(booking, now) || requestStarted(booking, now) ? <Badge tone="warning" icon="calendar-outline">{requests("elapsed")}</Badge> : null}
        {amount ? <Text color="onBrand" weight="semibold">{amount.label} · {amount.value}</Text> : null}
      </Card>

      <RespondNoticeBanner notice={respond.notice} onDismiss={respond.dismissNotice} />

      <Callout tone={CALLOUT_TONE[step.tone] ?? "info"} title={expired ? expiry("expired") : step.title} accessibilityLiveRegion="polite">
        {expired ? expiry("missed") : deadline ? expiry("welper", { when: deadline }) : step.body}
      </Callout>
      {ready && <Reschedule key={`move-${booking.id}`} booking={booking} />}

      {report && report.status !== "withdrawn" ? (
        <ProblemReportSection
          report={report}
          formatAt={at}
          onOpen={() => router.push({ pathname: "/jobs/[id]/problem", params: { id: booking.id } })}
          onAnswer={() => router.push({ pathname: "/jobs/[id]/answer", params: { id: booking.id } })}
        />
      ) : null}

      {ready && <AddToCalendar key={booking.id} booking={booking} service={service} now={now} />}

      {series.data ? (
        <SeriesCard
          series={series.data}
          bookingId={booking.id}
          isWelper
          otherName={name}
          onSkipVisit={canCancel ? () => setCancelOpen(true) : undefined}
          onOpenVisit={(visitId) => router.push({ pathname: "/jobs/[id]", params: { id: visitId } })}
        />
      ) : null}

      <CustomerCard booking={booking} format={format} />
      {canMessageBookingParticipant(booking) ? (
        <ListSection>
          <MessageRow booking={booking} name={booking.customerFirstName?.trim() || null} />
        </ListSection>
      ) : null}

      <ListSection
        header={t("scheduleHeader")}
        footer={
          [
            zoneDiffers ? t("timeZoneFooter", { zone: timeZoneLabel(zone, format.intlLocale) ?? zone }) : null,
            booking.status === "accepted" ? tWeb("checkInArrivalHint") : null,
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        separatorInset={LIST_ICON_INSET}
      >
        <ListItem
          icon="calendar-outline"
          title={format.date(booking, "long")}
          accessibilityLabel={`${t("date")}, ${format.date(booking, "long")}`}
        />
        {timeRange ? <ListItem icon="time-outline" title={timeRange} accessibilityLabel={`${t("time")}, ${timeRange}`} /> : null}
        {booking.durationMinutes ? (
          <ListItem
            icon="hourglass-outline"
            title={format.duration(booking.durationMinutes)}
            accessibilityLabel={`${t("duration")}, ${format.duration(booking.durationMinutes)}`}
          />
        ) : null}
      </ListSection>

      {fullAddress ? (
        <ListSection header={t("addressHeader")} separatorInset={LIST_ICON_INSET}>
          <ListItem
            icon="location-outline"
            title={address.line1 ?? address.line2 ?? ""}
            subtitle={address.line1 ? (address.line2 ?? undefined) : undefined}
            accessibilityLabel={`${t("addressHeader")}, ${fullAddress}`}
          />
          {canGetDirections ? (
            <ListItem
              icon="map-outline"
              title={t("openInMaps")}
              onPress={() => void openMaps()}
              accessibilityHint={t("openInMapsHint")}
            />
          ) : null}
        </ListSection>
      ) : null}

      <InfoCard header={t("answersHeader")} rows={answers.map((row) => ({ key: row.key, label: row.label, value: row.value }))} />
      {booking.notes?.trim() ? (
        <InfoCard header={t("notesHeader")} rows={[{ key: "notes", value: booking.notes.trim() }]} />
      ) : null}

      <ListSection header={t("moneyHeader")} footer={moneyFooter}>
        {earned !== null ? (
          <ListItem
            title={t("youEarned")}
            trailing={
              <Text weight="semibold" color="success" style={styles.amount}>
                {format.moneyCents(earned)}
              </Text>
            }
            accessibilityLabel={`${t("youEarned")}, ${format.moneyCents(earned)}`}
          />
        ) : null}
        {receipt ? (
          <ListItem
            title={t("customerCharged")}
            value={format.moneyCents(receipt.totalCents)}
            accessibilityLabel={`${t("customerCharged")}, ${format.moneyCents(receipt.totalCents)}`}
          />
        ) : booking.totalPrice != null && booking.totalPrice > 0 ? (
          <ListItem
            title={t("customerTotal")}
            value={format.money(booking.totalPrice)}
            accessibilityLabel={`${t("customerTotal")}, ${format.money(booking.totalPrice)}`}
          />
        ) : null}
        {booking.promo ? (
          <ListItem title={t("promo")} value={t("promoValue", { percentage: booking.promo.percentage })} />
        ) : null}
      </ListSection>

      {booking.serviceReceipt && receipt ? (
        <ListSection header={tWeb("serviceReceiptTitle")} footer={booking.serviceReceipt.notes?.trim() || undefined}>
          <ListItem
            title={tWeb("billingPeriod")}
            subtitle={`${at(booking.serviceReceipt.billingCheckInAt)} – ${format.instant(booking.serviceReceipt.billingCheckOutAt, zone, { hour: "numeric", minute: "2-digit" })}`}
          />
          <ListItem title={t("billedTime")} value={format.duration(receipt.billedMinutes)} />
          <ListItem title={tWeb("amountCharged")} value={format.moneyCents(receipt.totalCents)} />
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
        <TimelineList events={timeline} label={(key: TimelineKey) => expired && key === "cancelled" ? expiry("expired") : t(`timeline.${key}`)} formatAt={at} />
      </View>

      {canCancel ? (
        <ListSection header={t("manageHeader")} footer={t("cancelFooter")} separatorInset={LIST_ICON_INSET}>
          <ListItem
            icon="close-circle-outline"
            iconColor="danger"
            title={t("cancelJob")}
            destructive
            onPress={() => setCancelOpen(true)}
          />
        </ListSection>
      ) : null}

      {canCancel ? (
        <CancelJobSheet booking={booking} customerName={name} visible={cancelOpen} onClose={() => setCancelOpen(false)} />
      ) : null}
      <DeclineSheet
        booking={declineOpen && booking.status === "pending" ? booking : null}
        onClose={() => setDeclineOpen(false)}
        onDecline={respond.decline}
        busy={respond.decliningId === booking.id}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  topBarSplit: { justifyContent: "space-between" },
  skeleton: { gap: SPACE["4"] },
  hero: { gap: SPACE["3"], alignItems: "flex-start" },
  amount: { fontVariant: ["tabular-nums"] },
  section: { gap: SPACE["2"] },
  sectionHeader: { paddingHorizontal: SPACE["4"] },
});
