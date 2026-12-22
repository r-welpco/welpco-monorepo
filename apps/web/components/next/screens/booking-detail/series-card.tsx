"use client";

import { errorText } from "@/lib/api/error-text";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Repeat } from "lucide-react";
import { Badge, Btn, Callout, Section } from "@/components/next/ui";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { formatClockRange } from "@/components/next/lib/clock";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import {
  useAcceptBookingSeries,
  useBookingSeries,
  useConfirmBookingSeries,
  useStopBookingSeries,
} from "@/lib/hooks/use-booking-series";
import type { BookingSeriesVisitState } from "@/lib/services/booking-series-service";

const STATE_TONE: Record<BookingSeriesVisitState, "gray" | "green" | "amber" | "red"> = {
  requested: "amber",
  planned: "gray",
  conflict: "red",
  excluded: "gray",
  skipped: "gray",
  booked: "green",
  cancelled: "gray",
  done: "green",
};

function parseDay(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}

/**
 * The recurring booking a visit belongs to: its pattern, the coming visits,
 * and the actions on the series as a whole.
 */
export function SeriesCard({
  seriesId,
  bookingId,
  bookingStatus,
  isWelper,
  otherName,
  onSkipVisit,
}: {
  seriesId: string;
  /** The visit this page shows, so it is not linked to itself. */
  bookingId: string;
  /** The visit's status: when it changes (accepted, skipped), the series is read again. */
  bookingStatus: string;
  isWelper: boolean;
  otherName: string;
  /** Opens the page's own cancel dialog for this visit, when it can be cancelled. */
  onSkipVisit?: () => void;
}) {
  const t = useTranslations("next.bookingDetail.series");
  const locale = useLocale();
  const dateLocale = useDateFnsLocale();
  const { data: series, refetch } = useBookingSeries(seriesId);
  const accept = useAcceptBookingSeries();
  const stop = useStopBookingSeries();
  const confirm = useConfirmBookingSeries();
  const [leftOut, setLeftOut] = useState<string[] | null>(null);
  const [stopOpen, setStopOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refetch();
  }, [bookingStatus, refetch]);

  if (!series) return null;

  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(parseDay(series.startDate));
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });
  const longDay = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", year: "numeric" });
  const time = formatClockRange(series.startTime, series.endTime, dateLocale) ?? "";
  const pattern = t(series.intervalWeeks === 2 ? "patternBiweekly" : "patternWeekly", { weekday, time });
  const ends = series.endDate
    ? t("endsOn", { date: longDay.format(parseDay(series.endDate)) })
    : series.maxVisits
      ? t("endsAfter", { count: series.maxVisits })
      : t("endsOpen");

  // Dates the Welper is busy on start out left out; they can change that before accepting.
  const choosable = series.canAccept
    ? series.visits.filter((visit) => visit.state === "planned" || visit.state === "conflict")
    : [];
  const excluded = leftOut ?? choosable.filter((visit) => visit.state === "conflict").map((visit) => visit.date);
  const toggle = (date: string) =>
    setLeftOut(excluded.includes(date) ? excluded.filter((item) => item !== date) : [...excluded, date]);

  const fail = (cause: unknown) => setError(errorText(cause, t("failed")));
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

  return (
    <Section
      className="nx-booking-series"
      title={
        <span className="nx-booking-series-title">
          <Repeat size={18} aria-hidden="true" />
          {t("title")}
        </span>
      }
    >
      <p className="nx-booking-detail-p nx-booking-series-pattern">{pattern}</p>
      {series.status === "pending" || series.status === "active" ? <p className="nx-small">{ends}</p> : null}

      {endedText ? <Callout tone="gray">{endedText}</Callout> : null}
      {kept > 0 ? <Callout tone="amber">{t("keptVisits", { count: kept })}</Callout> : null}

      {series.needsConfirmation ? (
        <Callout
          tone="amber"
          title={t("confirm.title")}
          action={
            series.canConfirm ? (
              <Btn
                size="sm"
                loading={confirm.isPending}
                onClick={() => {
                  setError(null);
                  confirm.mutate(series.id, { onError: fail });
                }}
              >
                {t("confirm.action")}
              </Btn>
            ) : undefined
          }
        >
          {series.canConfirm
            ? t("confirm.customer", { date: longDay.format(parseDay(series.confirmBy)) })
            : t("confirm.welper", { name: otherName, date: longDay.format(parseDay(series.confirmBy)) })}
        </Callout>
      ) : null}

      {series.visits.length > 0 ? (
        <>
          <h3 className="nx-booking-series-sub">{t("visitsTitle")}</h3>
          <ul className="nx-booking-series-visits">
            {series.visits.map((visit) => {
              const label = day.format(parseDay(visit.date));
              const visitTime = visit.startTime && visit.endTime && formatClockRange(visit.startTime, visit.endTime, dateLocale);
              const title = visitTime ? label + " · " + visitTime : label;
              const canChoose = choosable.some((item) => item.date === visit.date);
              const isLeftOut = canChoose && excluded.includes(visit.date);
              return (
                <li key={visit.date}>
                  <div>
                    {visit.bookingId && visit.bookingId !== bookingId ? (
                      <Link href={`/dashboard/bookings/${encodeURIComponent(visit.bookingId)}`}>{title}</Link>
                    ) : (
                      <span className={visit.bookingId === bookingId ? "nx-booking-series-current" : undefined}>
                        {title}
                      </span>
                    )}
                    {visit.originalDate && <div className="nx-muted nx-small">
                      {t("movedFrom", { date: day.format(parseDay(visit.originalDate)), time })}
                    </div>}
                  </div>
                  <span className="nx-booking-series-state">
                    {visit.bookingId === bookingId ? <span className="nx-small">{t("thisVisit")}</span> : null}
                    {isLeftOut && visit.state !== "conflict" ? (
                      <Badge tone="gray">{t("state.excluded")}</Badge>
                    ) : (
                      <Badge tone={STATE_TONE[visit.state]}>
                        {t(visit.state === "conflict" && !isWelper ? "state.conflictCustomer" : `state.${visit.state}`)}
                      </Badge>
                    )}
                    {canChoose ? (
                      <label className="nx-booking-series-leave">
                        <input type="checkbox" checked={isLeftOut} onChange={() => toggle(visit.date)} />
                        {t("leaveOut")}
                      </label>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {series.canAccept ? (
        <>
          <p className="nx-small">{t("acceptNote")}</p>
          {excluded.length > 0 ? (
            <div className="nx-booking-series-actions">
              <Btn
                loading={accept.isPending}
                onClick={() => {
                  setError(null);
                  accept.mutate({ seriesId: series.id, excludedDates: excluded }, { onError: fail });
                }}
              >
                {t("acceptWithout", { count: excluded.length })}
              </Btn>
            </div>
          ) : null}
        </>
      ) : series.status === "pending" ? (
        <p className="nx-small">{t("pendingNote", { name: otherName })}</p>
      ) : null}

      {series.status === "active" ? (
        <>
          <p className="nx-small">{isWelper ? t("rulesWelper") : t("rulesCustomer")}</p>
          <div className="nx-booking-series-actions">
            {onSkipVisit ? (
              <Btn variant="secondary" size="sm" onClick={onSkipVisit}>
                {t("skipVisit")}
              </Btn>
            ) : null}
            <Btn variant="secondary" size="sm" onClick={() => setStopOpen(true)}>
              {t("stop.action")}
            </Btn>
          </div>
        </>
      ) : null}

      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : null}

      <ConfirmDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        title={t("stop.title")}
        description={isWelper ? t("stop.descriptionWelper", { name: otherName }) : t("stop.descriptionCustomer")}
        confirmLabel={t("stop.confirm")}
        cancelLabel={t("stop.keep")}
        variant="danger"
        pending={stop.isPending}
        onConfirm={() => {
          setError(null);
          stop.mutate(
            { seriesId: series.id },
            { onSuccess: () => setStopOpen(false), onError: (cause) => { setStopOpen(false); fail(cause); } },
          );
        }}
      />
    </Section>
  );
}
