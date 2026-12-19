"use client";

import { useLocale, useNow, useTranslations } from "next-intl";
import { CalendarClock } from "lucide-react";
import { Btn, Section, Field, Input } from "@/components/next/ui";
import { DayChips } from "@/components/next/ui/when-picker";
import { formatClock } from "@/components/next/lib/clock";
import { ApiClientError } from "@/lib/api/client";
import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { openingRangeStart, serviceTodayIso, visitOptions, zonedStartMs } from "@welpco/domain";
import { changeAppointment, moveOpeningsQuery, type BookingItem, type MoveDetails, type MoveAction } from "@/lib/services/booking-service";

export function Reschedule({ booking }: { booking: BookingItem }) {
  const t = useTranslations("dashboard.bookingsDetail.move");
  if (booking.reschedule) return <MoveEditor booking={booking} move={booking.reschedule} />;
  if (booking.status !== "accepted" || !booking.rescheduleUnavailable) return null;
  const reason = t(`blocked.${booking.rescheduleUnavailable}`);
  return (
    <div className="nx-col nx-gap-2">
      <Btn variant="secondary" disabled aria-describedby="reschedule-reason">
        <CalendarClock size={17} aria-hidden />{t(booking.seriesId ? "visit" : "open")}
      </Btn>
      <p id="reschedule-reason" className="nx-muted nx-booking-detail-p">{reason}</p>
    </div>
  );
}

function MoveEditor({ booking, move }: { booking: BookingItem; move: MoveDetails }) {
  const t = useTranslations("dashboard.bookingsDetail.move");
  const locale = useLocale();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const zone = booking.timezoneName!;
  const { pending } = move;
  const now = useNow().getTime();
  const earliest = Date.parse(move.earliest);
  const first = serviceTodayIso(zone, earliest);
  const minimum = move.visitWindow && move.visitWindow.from > first ? move.visitWindow.from : first;
  const latest = move.latest ? Date.parse(move.latest) : undefined;
  const last = latest == null ? undefined : serviceTodayIso(zone, latest);
  const maximum = move.visitWindow && (!last || move.visitWindow.through < last) ? move.visitWindow.through : last;
  const from = openingRangeStart(minimum, date);
  const options = useQuery(moveOpeningsQuery(booking.id, from, editing && !pending));
  const { day, days } = visitOptions(options.data, date, time, booking.durationMinutes!, earliest, latest);
  const original = Date.parse(move.originalStart);
  const same = zonedStartMs(date, time, zone) === original;
  const when = (iso: string) => new Intl.DateTimeFormat(locale, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: zone, timeZoneName: "short",
  }).format(new Date(iso));
  const change = useMutation({
    mutationFn: (action: MoveAction) => changeAppointment(booking.id, pending, action, date, time),
    retry: false,
    onSuccess: () => { setEditing(false); setDate(""); setTime(""); },
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ["booking", booking.id] }),
      client.invalidateQueries({ queryKey: ["bookings"] }),
      booking.seriesId && client.invalidateQueries({ queryKey: ["booking-series", booking.seriesId] }),
      client.invalidateQueries({ queryKey: ["booking-openings"] }),
    ]),
  });
  const busy = change.isPending;
  const pick = (value: string) => { setDate(value); setTime(""); change.reset(); };
  const problem = change.isError ? t(change.error instanceof ApiClientError && change.error.statusCode === 503 ? "temporary" : "error") : time && same ? t("same")
    : time && options.data && !day?.fits ? t("invalid") : null;
  const success = change.isSuccess && !pending && change.variables !== "request"
    ? t(change.variables === "accept" ? (move.reusesHold ? "holdSuccess" : "accepted") : "kept") : null;
  const title = pending ? t(pending.mine ? "mine" : "theirs") : t("title");

  if (!pending && !editing) return (
    <div className="nx-col nx-gap-2">
      {success && <p role="status">{success}</p>}
      <Btn variant="secondary" onClick={() => { change.reset(); setEditing(true); }}><CalendarClock size={17} />{t(booking.seriesId ? "visit" : "open")}</Btn>
    </div>
  );
  return (
    <Section title={title}>
      <p className="nx-muted">{t("current")} · {when(move.originalStart)}</p>
      {pending ? (
        <>
          <strong>{t("proposed")} · {when(pending.proposedStart)}</strong>
          <p>{t(pending.mine ? "until" : "reply", { when: when(pending.expiresAt) })}</p>
        </>
      ) : (
        <>
          {move.latest && maximum === last && <p className="nx-muted">{t("limited", { when: when(move.latest) })}</p>}
          {days.length > 0 && <DayChips value={date} onChange={pick} openings={days} today={serviceTodayIso(zone, now)} />}
          <div className="nx-row nx-gap-2">
            <Field flex="1" label={t("date")}>{({ id }) => (
              <Input id={id} type="date" min={minimum} max={maximum} value={date} disabled={busy} onChange={event => pick(event.target.value)} />
            )}</Field>
            <Field flex="1" label={t("time")}>{({ id }) => (
              <Input id={id} type="time" value={time} disabled={busy || !date} onChange={event => setTime(event.target.value)} />
            )}</Field>
          </div>
          <p className="nx-small nx-muted">{t("zone", { zone })}</p>
          {options.isFetching ? <p role="status">{t("loading")}</p> : options.isError ? (
            <Btn variant="secondary" onClick={() => void options.refetch()}>{t("retry")}</Btn>
          ) : move.latest && !days.some(item => item.starts.length) ? <p>{t("none")}</p> : day && (day.starts.length ? (
            <div className="nx-when-chips" role="group" aria-label={t("available")}>
              {day.starts.map(start => <button key={start} type="button" className="nx-chip nx-when-chip"
                aria-pressed={time === start} disabled={busy || zonedStartMs(date, start, zone) === original}
                onClick={() => setTime(start)}>{formatClock(start, locale)}</button>)}
            </div>
          ) : <p>{t("empty")}</p>)}
        </>
      )}
      <p className="nx-muted">{booking.seriesId && t("visitNote") + " "}{t("note")}</p>
      {move.reusesHold && <p>{t("hold")}</p>}
      {problem && <p role="alert">{problem}</p>}
      <div className="nx-row nx-gap-2 nx-booking-detail-btns">
        {!pending?.mine && <Btn disabled={busy || (!pending && (!day?.fits || same || options.isError))}
          onClick={() => change.mutate(pending ? "accept" : "request")}>{t(pending ? "accept" : "request")}</Btn>}
        <Btn variant="secondary" disabled={busy} onClick={() => pending
          ? change.mutate(pending.mine ? "withdraw" : "decline") : setEditing(false)}>
          {t(!pending ? "close" : pending.mine ? "withdraw" : "decline")}
        </Btn>
      </div>
    </Section>
  );
}
