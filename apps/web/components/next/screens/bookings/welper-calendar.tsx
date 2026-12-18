"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useNow, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, List, Plus } from "lucide-react";
import { calendarDays, moveDay, checkTimeOff, spansSeveralDays, parseDateOnly, todayLocalIso, weekDates } from "@welpco/domain";
import { welperWeekQuery } from "@/lib/services/booking-service";
import { useAvailability, useAvailabilityExceptions, useAddAvailabilityException, useRemoveAvailabilityException } from "@/lib/hooks/use-profile";
import { formatClock, formatClockRange } from "@/components/next/lib/clock";
import { Btn, Callout, Card, Field, FormLine, Input, LinkBtn, Page, PageHeader, Switch } from "@/components/next/ui";
import "./welper-calendar.css";

type Props = { userId: string; date: string };
const list = "/dashboard/bookings";

export function WelperCalendar({ userId, date }: Props) {
  const t = useTranslations("next.bookings.schedule");
  const locale = useLocale();
  const today = todayLocalIso(useNow({ updateInterval: 60_000 }));
  const dates = weekDates(date);
  const visits = useQuery(welperWeekQuery(dates[0]!, dates[6]!));
  const hours = useAvailability(userId);
  const exceptions = useAvailabilityExceptions(userId);
  const add = useAddAvailabilityException(userId);
  const remove = useRemoveAvailabilityException(userId);
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const [start, setStart] = useState("13:00");
  const [end, setEnd] = useState("14:00");
  const [removing, setRemoving] = useState("");
  const busy = add.isPending || remove.isPending || exceptions.isFetching;

  const days = calendarDays(dates, visits.data?.data ?? [], exceptions.data ?? []);
  const selected = days.find((day) => day.date === date)!;
  const display = (iso: string, options: Intl.DateTimeFormatOptions) =>
    parseDateOnly(iso)!.toLocaleDateString(locale, options);
  const short = (iso: string) => display(iso, { month: "short", day: "numeric" });
  const title = display(date, { weekday: "long", month: "long", day: "numeric" });
  const schedule = hours.data;
  const shifts = schedule?.timeSlots.filter((slot) => slot.dayOfWeek === parseDateOnly(date)!.getDay()) ?? [];
  const work = shifts.length ? shifts.map((slot) => formatClockRange(slot.startTime, slot.endTime, locale)).join(" · ")
    : schedule?.flexibleWithoutHours && !schedule.timeSlots.length ? t("flex") : t("closed");
  const { invalid, duplicate, overlap } = checkTimeOff(selected, all, start, end);
  const failed = visits.isError || hours.isError || exceptions.isError;
  const loading = visits.isPending || hours.isPending || exceptions.isPending;

  function go(next: string) {
    if (busy || !parseDateOnly(next)) return;
    setEditing(false);
    setAll(false);
    setRemoving("");
    add.reset();
    remove.reset();
    window.history.replaceState(null, "", list + "?calendar=" + next);
  }

  return (
    <Page className="nx-agenda-page">
      <PageHeader title={t("title")} actions={
        <LinkBtn href={list} variant="secondary" size="sm"><List size={17} aria-hidden />{t("list")}</LinkBtn>
      } />
      <Card className="nx-agenda">
        <div className="nx-agenda-bar">
          <strong>{short(dates[0]!)} – {short(dates[6]!)}, {dates[6]!.slice(0, 4)}</strong>
          <div className="nx-agenda-actions">
            <Btn size="sm" variant="secondary" aria-label={t("prev")} onClick={() => go(moveDay(date, -7))}><ChevronLeft size={17} /></Btn>
            <Btn size="sm" variant="secondary" onClick={() => go(today)}>{t("today")}</Btn>
            <Btn size="sm" variant="secondary" aria-label={t("next")} onClick={() => go(moveDay(date, 7))}><ChevronRight size={17} /></Btn>
          </div>
        </div>
        {failed ? <Callout tone="red" action={<Btn size="sm" onClick={() => {
          void visits.refetch(); void hours.refetch(); void exceptions.refetch();
        }}>{t("retry")}</Btn>}>{t("error")}</Callout> : loading ? <p role="status">{t("loading")}</p> : (
          <>
            <div className="nx-agenda-grid" role="group" aria-label={t("choose")}>
              {days.map((day) => (
                <button key={day.date} type="button" aria-pressed={date === day.date} onClick={() => go(day.date)}
                  aria-current={day.date === today ? "date" : undefined}
                  aria-label={[short(day.date), t("count", { count: day.jobs.length }), day.off.length ? t("off") : ""].join(" ")}>
                  <span>{display(day.date, { weekday: "short" })}</span>
                  <strong>{Number(day.date.slice(-2))}</strong>
                  <span className="nx-agenda-dots">
                    {day.jobs.some(j => j.status !== "pending") && <i />}
                    {day.jobs.some(j => j.status === "pending") && <i data-kind="pending" />}
                    {day.off.length > 0 && <i data-kind="off" />}
                  </span>
                  {day.jobs.map(job => <span className="nx-agenda-event" key={job.id} data-kind={job.status}>
                    <b>{job.scheduledStartTime && formatClock(job.scheduledStartTime, locale)}</b>
                    {job.status === "pending" ? t("request") : job.customerFirstName || t("visit")}
                  </span>)}
                  {day.off.map(item => <span className="nx-agenda-event" data-kind="off" key={item.id}>
                    <b>{item.startTime ? formatClock(item.startTime, locale) : t("all")}</b>{t("off")}
                  </span>)}
                </button>
              ))}
            </div>
            <div className="nx-agenda-key">
              <span><i />{t("booked")}</span><span><i data-kind="pending" />{t("request")}</span>
              <span><i data-kind="off" />{t("off")}</span>
            </div>
            <div className="nx-agenda-bar">
              <div><h2>{title}</h2><span className="nx-muted">{work}</span></div>
              <div className="nx-agenda-actions">
                <LinkBtn href="/dashboard/profile?tab=availability" size="sm" variant="secondary">{t("hours")}</LinkBtn>
                {!editing && date >= today && <Btn size="sm" onClick={() => { setEditing(true); setRemoving(""); }}>
                  <Plus size={16} aria-hidden />{t("block")}
                </Btn>}
              </div>
            </div>
            {editing && (
              <form className="nx-agenda-form" onSubmit={(event) => {
                event.preventDefault();
                if (invalid || duplicate || busy) return;
                add.mutate({ date: new Date(date + "T00:00Z"), available: false,
                  ...(!all && { startTime: start, endTime: end }) }, { onSuccess: () => setEditing(false) });
              }}>
                <div className="nx-agenda-actions"><Switch label={t("all")} checked={all} onChange={setAll} />{t("all")}</div>
                {!all && <FormLine>
                  <Field label={t("start")}>{({ id }) => <Input id={id} type="time" required value={start} onChange={e => setStart(e.target.value)} />}</Field>
                  <Field label={t("end")}>{({ id }) => <Input id={id} type="time" required value={end} onChange={e => setEnd(e.target.value)} />}</Field>
                </FormLine>}
                {invalid || duplicate || overlap ? <Callout tone="amber" role="alert">
                  {invalid ? t("invalid") : duplicate ? t("duplicate") : t("overlap")}
                </Callout> : null}
                <div className="nx-agenda-actions">
                  <Btn type="submit" size="sm" loading={add.isPending} disabled={invalid || duplicate || busy}>
                    {overlap ? t("saveAnyway") : t("save")}
                  </Btn>
                  <Btn size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(false)}>{t("cancel")}</Btn>
                </div>
              </form>
            )}
            {(add.isError || remove.isError) && <Callout tone="red">{t("failed")}</Callout>}
            {selected.conflicts && <Callout tone="amber">{t("warning")}</Callout>}
            {selected.jobs.map(job => (
              <Link key={job.id} href={list + "/" + job.id + "?calendar=" + date} className="nx-agenda-item" data-kind={job.status}>
                <strong>{formatClockRange(job.scheduledStartTime, job.scheduledEndTime, locale)}</strong>
                <span>{job.offeringLabel || t("visit")} · {job.customerFirstName}</span>
                <b>{job.status === "pending" ? t("request") : job.status === "in_progress" ? t("live") : t("booked")}</b>
                <ChevronRight size={18} aria-hidden />
              </Link>
            ))}
            {selected.off.map(item => (
              <div className="nx-agenda-item" data-kind="off" key={item.id}>
                <strong>{formatClockRange(item.startTime, item.endTime, locale) || t("all")}</strong>
                <span>{t("off")}{item.reason && " · " + item.reason}</span>
                {spansSeveralDays(item) ? <span>{t("range")}</span> : removing === item.id ? <>
                  <span>{t("confirm")}</span>
                  <Btn size="sm" variant="danger" disabled={busy} loading={remove.isPending} onClick={() =>
                    remove.mutate(item.id, { onSuccess: () => setRemoving("") })}>{t("remove")}</Btn>
                  <Btn size="sm" variant="secondary" onClick={() => setRemoving("")}>{t("cancel")}</Btn>
                </> : <Btn size="sm" variant="secondary" disabled={busy} onClick={() => { setEditing(false); setRemoving(item.id); }}>{t("remove")}</Btn>}
              </div>
            ))}
            {!selected.jobs.length && !selected.off.length && <p className="nx-agenda-empty">{t("empty")}</p>}
          </>
        )}
      </Card>
    </Page>
  );
}
