import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { parseDateOnly } from "@welpco/domain";
import type { BookingSeriesVisitState } from "@welpco/api-client/services/booking-series-service";
import { Badge, Button, Callout, Card, Chip, Divider, Heading, Icon, SPACE, Text, type BadgeProps } from "@welpco/ui-native";
import {
  useAcceptBookingSeries,
  useBookingSeries,
  useConfirmBookingSeries,
  useStopBookingSeries,
} from "@/data/booking-series";
import { formatTimeRange, useDateLocale } from "@/features/booking/format";
import { useTranslations } from "@/i18n";

const STATE_TONE: Record<BookingSeriesVisitState, NonNullable<BadgeProps["tone"]>> = {
  requested: "warning",
  planned: "neutral",
  conflict: "danger",
  excluded: "neutral",
  skipped: "neutral",
  booked: "success",
  cancelled: "neutral",
  done: "success",
};

export interface SeriesCardProps {
  seriesId: string;
  /** The visit this screen shows, so it is not linked to itself. */
  bookingId: string;
  isWelper: boolean;
  otherName: string;
  /** Opens this screen's own cancel sheet for the visit, when it can be cancelled. */
  onSkipVisit?: () => void;
  onOpenVisit: (bookingId: string) => void;
}

/**
 * The recurring booking a visit belongs to: its pattern, the coming visits,
 * and the actions on the series as a whole. Same rules as web.
 */
export function SeriesCard({ seriesId, bookingId, isWelper, otherName, onSkipVisit, onOpenVisit }: SeriesCardProps) {
  const t = useTranslations("mobile.bookings.series");
  const locale = useDateLocale();
  const { data: series } = useBookingSeries(seriesId);
  const accept = useAcceptBookingSeries();
  const stop = useStopBookingSeries();
  const confirm = useConfirmBookingSeries();
  const [leftOut, setLeftOut] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!series) return null;

  const format = (iso: string, options: Intl.DateTimeFormatOptions) => {
    const date = parseDateOnly(iso);
    return date ? new Intl.DateTimeFormat(locale, options).format(date) : iso;
  };
  const day = (iso: string) => format(iso, { weekday: "short", month: "short", day: "numeric" });
  const longDay = (iso: string) => format(iso, { month: "long", day: "numeric", year: "numeric" });
  const pattern = t(series.intervalWeeks === 2 ? "patternBiweekly" : "patternWeekly", {
    weekday: format(series.startDate, { weekday: "long" }),
    time: formatTimeRange(series.startTime, series.endTime, locale),
  });
  const ends = series.endDate
    ? t("endsOn", { date: longDay(series.endDate) })
    : series.maxVisits
      ? t("endsAfter", { count: series.maxVisits })
      : t("endsOpen");
  const live = series.status === "pending" || series.status === "active";

  // Dates the Welper is busy on start out left out; they can change that before accepting.
  const choosable = series.canAccept
    ? series.visits.filter((visit) => visit.state === "planned" || visit.state === "conflict")
    : [];
  const excluded = leftOut ?? choosable.filter((visit) => visit.state === "conflict").map((visit) => visit.date);
  const toggle = (date: string) =>
    setLeftOut(excluded.includes(date) ? excluded.filter((item) => item !== date) : [...excluded, date]);

  const fail = (cause: unknown) => setError(cause instanceof Error && cause.message ? cause.message : t("failed"));
  const kept = stop.data?.keptBookingIds?.length ?? 0;

  const endedText =
    series.status === "declined"
      ? t("ended.declined")
      : series.status === "ended"
        ? series.endReason === "missed_visits"
          ? t("ended.missed")
          : series.endReason === "not_confirmed"
            ? t("ended.notConfirmed")
            : series.endReason === "completed"
              ? t("ended.completed")
              : series.endedBy === (isWelper ? "welper" : "customer")
                ? t("ended.byYou")
                : series.endedBy === "system"
                  ? t("ended.generic")
                  : t("ended.byOther", { name: otherName })
        : null;

  function askStop() {
    if (!series) return;
    Alert.alert(t("stop.title"), isWelper ? t("stop.descriptionWelper", { name: otherName }) : t("stop.descriptionCustomer"), [
      { text: t("stop.keep"), style: "cancel" },
      {
        text: t("stop.confirm"),
        style: "destructive",
        onPress: () => {
          setError(null);
          stop.mutate({ seriesId: series.id }, { onError: fail });
        },
      },
    ]);
  }

  return (
    <Card style={styles.card}>
      <View style={styles.title}>
        <Icon name="repeat-outline" size={20} color="primary" />
        <Heading size="4">{t("title")}</Heading>
      </View>
      <View style={styles.text}>
        <Text weight="medium">{pattern}</Text>
        {live ? (
          <Text size="2" color="muted">
            {ends}
          </Text>
        ) : null}
      </View>

      {endedText ? <Callout tone="info">{endedText}</Callout> : null}
      {kept > 0 ? <Callout tone="warning">{t("keptVisits", { count: kept })}</Callout> : null}

      {series.needsConfirmation ? (
        <>
          <Callout tone="warning" title={t("confirm.title")}>
            {series.canConfirm
              ? t("confirm.customer", { date: longDay(series.confirmBy) })
              : t("confirm.welper", { name: otherName, date: longDay(series.confirmBy) })}
          </Callout>
          {series.canConfirm ? (
            <Button
              size="2"
              loading={confirm.isPending}
              onPress={() => {
                setError(null);
                confirm.mutate(series.id, { onError: fail });
              }}
            >
              {t("confirm.action")}
            </Button>
          ) : null}
        </>
      ) : null}

      {series.visits.length > 0 ? (
        <View>
          <Text size="2" weight="medium" color="muted" accessibilityRole="header">
            {t("visitsTitle")}
          </Text>
          {series.visits.map((visit, index) => {
            const current = visit.bookingId === bookingId;
            const target = visit.bookingId && !current ? visit.bookingId : null;
            const canChoose = choosable.some((item) => item.date === visit.date);
            const isLeftOut = canChoose && excluded.includes(visit.date);
            const state =
              isLeftOut && visit.state !== "conflict"
                ? t("state.excluded")
                : t(visit.state === "conflict" && !isWelper ? "state.conflictCustomer" : `state.${visit.state}`);
            const label = visit.startTime && visit.endTime
              ? day(visit.date) + " · " + formatTimeRange(visit.startTime, visit.endTime, locale)
              : day(visit.date);
            const moved = visit.originalDate && t("movedFrom", {
              date: day(visit.originalDate), time: formatTimeRange(series.startTime, series.endTime, locale),
            });
            const summary = [label, moved, state].filter(Boolean).join(", ");
            const body = (
              <>
                <View style={styles.visitWhen}>
                  <Text weight={current ? "semibold" : "regular"} color={target ? "primary" : undefined}>
                    {label}
                  </Text>
                  {moved && <Text size="2" color="muted">{moved}</Text>}
                  {current ? (
                    <Text size="2" color="muted">
                      {t("thisVisit")}
                    </Text>
                  ) : null}
                </View>
                <Badge size="1" tone={isLeftOut && visit.state !== "conflict" ? "neutral" : STATE_TONE[visit.state]}>
                  {state}
                </Badge>
              </>
            );
            return (
              <View key={visit.date}>
                {index > 0 ? <Divider /> : null}
                <View style={styles.visit}>
                  {target ? (
                    <Pressable
                      style={styles.visitMain}
                      accessibilityRole="link"
                      accessibilityLabel={summary}
                      accessibilityHint={t("visitHint")}
                      onPress={() => onOpenVisit(target)}
                    >
                      {body}
                    </Pressable>
                  ) : (
                    <View style={styles.visitMain} accessible accessibilityLabel={summary}>
                      {body}
                    </View>
                  )}
                  {canChoose ? (
                    <Chip
                      label={t("leaveOut")}
                      selected={isLeftOut}
                      accessibilityLabel={`${t("leaveOut")}, ${label}`}
                      accessibilityHint={t("leaveOutHint")}
                      onPress={() => toggle(visit.date)}
                    />
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {series.canAccept ? (
        <>
          <Text size="2" color="muted">
            {t("acceptNote")}
          </Text>
          {excluded.length > 0 ? (
            <Button
              loading={accept.isPending}
              onPress={() => {
                setError(null);
                accept.mutate({ seriesId: series.id, excludedDates: excluded }, { onError: fail });
              }}
            >
              {t("acceptWithout", { count: excluded.length })}
            </Button>
          ) : null}
        </>
      ) : series.status === "pending" ? (
        <Text size="2" color="muted">
          {t("pendingNote", { name: otherName })}
        </Text>
      ) : null}

      {series.status === "active" ? (
        <>
          <Text size="2" color="muted">
            {isWelper ? t("rulesWelper") : t("rulesCustomer")}
          </Text>
          <View style={styles.actions}>
            {onSkipVisit ? (
              <Button size="2" variant="outline" color="neutral" style={styles.action} onPress={onSkipVisit}>
                {t("skipVisit")}
              </Button>
            ) : null}
            <Button
              size="2"
              variant="outline"
              color="danger"
              style={styles.action}
              loading={stop.isPending}
              onPress={askStop}
            >
              {t("stop.action")}
            </Button>
          </View>
        </>
      ) : null}

      {error ? <Callout tone="danger">{error}</Callout> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACE["3"] },
  title: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  text: { gap: SPACE["1"] },
  visit: { flexDirection: "row", alignItems: "center", gap: SPACE["2"], minHeight: 48 },
  visitMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACE["2"],
    paddingVertical: SPACE["2"],
  },
  visitWhen: { flexShrink: 1, gap: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  action: { flexGrow: 1 },
});
