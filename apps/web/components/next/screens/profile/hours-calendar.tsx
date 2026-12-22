"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { calendarPaletteQuery } from "@/lib/services/profile-service";
import { useIsDarkTheme } from "@/components/next/lib/use-is-dark-theme";
import { CalendarColors } from "./calendar-colors";
import { welperWeekQuery } from "@/lib/services/booking-service";
import { useAvailabilityExceptions } from "@/lib/hooks/use-profile";
import FullCalendar from "@fullcalendar/react";
import timeGrid from "@fullcalendar/react/timegrid";
import interaction from "@fullcalendar/react/interaction";
import forma from "@fullcalendar/react/themes/forma";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/forma/theme.css";
import "@fullcalendar/react/themes/forma/palettes/green.css";
import { CalendarCheck, CalendarOff, ChevronLeft, ChevronRight, Clock, Hourglass } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  calendarColors, calendarKinds, paletteName, type CalendarPalette,
  apiDayToUi, moveDay, parseDateOnly, previewPage, previewWeek, timeOffAction, todayLocalIso, weekDates, type PreviewBlock,
  fromMinutes, hoursLabel, minutesBetween, gridBounds, gridClock, gridDate, gridError, gridInterval, gridRange,
  type ApiTimeSlot, type IntervalSelection, type WeeklyGridProps,
} from "@welpco/domain";
import { Btn, Input, LinkBtn } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import "./hours-calendar.css";

const plugins = [timeGrid, interaction, forma];
const blockIcons = { booked: CalendarCheck, pending: Hourglass, off: CalendarOff, working: Clock };

export default function HoursCalendar({ welperId, editor, disabled: blocked, onChange, onTimeOff, preview }: WeeklyGridProps) {
  const disabled = blocked || !!preview;
  const t = useTranslations("next.profile.panels.availability");
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState<boolean>();
  const dark = useIsDarkTheme();
  const preference = calendarPaletteQuery(welperId);
  const saved = paletteName(useQuery(preference).data);
  const [draft, setDraft] = useState<CalendarPalette | null>(null);
  const colors = calendarColors(draft ?? saved, dark);
  const today = todayLocalIso();
  const [page, setPage] = useState(() => preview ? previewPage(today) : 0);
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState<IntervalSelection | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    // Observe only the width of a zero-height row. Calendar layout changes
    // the height of its parent while FullCalendar measures the time labels.
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 640));
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  const [week, setWeek] = useState(0);
  const [detail, setDetail] = useState<PreviewBlock | null>(null);
  const dates = weekDates(moveDay(today, week * 7));
  const firstVisible = dates[compact ? page * 2 : 0]!;
  const visits = useQuery({ ...welperWeekQuery(dates[0]!, dates[6]!), enabled: !!preview });
  const timeOff = useAvailabilityExceptions(preview?.id ?? "");
  const plan = preview && previewWeek(dates, editor.intervals, preview, visits.data?.data ?? [], timeOff.data ?? [], expanded);
  const intervals = plan?.blocks ?? editor.intervals;
  const { start, end } = plan?.bounds ?? gridBounds(intervals, expanded);
  const dateLabel = (date: string) => parseDateOnly(date)!.toLocaleDateString(locale, { month: "short", day: "numeric" });
  // A phone shows three days at a time: its one pair of arrows walks through the days, then the weeks.
  const shown = compact ? dates.slice(page * 2, page * 2 + 3) : dates;
  const range = dateLabel(shown[0]!) + " – " + dateLabel(shown.at(-1)!) + ", " + shown.at(-1)!.slice(0, 4);
  const warningDate = plan?.conflict ?? plan?.outside;
  const slotTime = (slot: ApiTimeSlot) => gridClock(slot.startTime, locale) + " – " + gridClock(slot.endTime, locale);
  const blockTime = (block: PreviewBlock) => block.untimed
    ? t(block.kind === "off" ? "grid.allDay" : "grid.unknown") : slotTime(block);
  const failed = visits.isError || timeOff.isError;
  const loading = visits.isPending || timeOff.isPending;
  function openPreview(block?: PreviewBlock) {
    if (!block) return;
    const action = !blocked && timeOffAction(block, today);
    if (action) onTimeOff(action);
    else setDetail(block);
  }

  function navigate(next: number, nextPage = next === 0 ? previewPage(today) : 0) {
    setWeek(next);
    setPage(nextPage);
    setDetail(null);
  }
  function step(by: 1 | -1) {
    if (!compact) return navigate(week + by);
    const next = page + by;
    if (next < 0) navigate(week - 1, 2);
    else if (next > 2) navigate(week + 1, 0);
    else navigate(week, next);
  }
  const day = (slot: ApiTimeSlot) => gridRange(slot).start.toLocaleDateString(locale, { weekday: "long" });
  const result = selection && editor.changeInterval(selection.original, selection.value);
  const issue = gridError(result?.error ?? null);

  function edit(original: ApiTimeSlot | null, value: ApiTimeSlot | null) {
    if (disabled) return;
    setNotice(value ? "" : t("grid.overnight"));
    setSelection(value && { original, value });
  }

  function move(info: { event: { id: string; start: Date | null; end: Date | null }; revert: () => void }) {
    const { id, start, end } = info.event;
    const original = intervals[Number(id)];
    const next = start && end && gridInterval(start, end);
    // FullCalendar mutates its event first. The validated draft is authoritative.
    info.revert();
    if (disabled || !original) return;
    if (!next) return setNotice(t("grid.overnight"));
    const change = editor.changeInterval(original, next);
    const error = gridError(change.error);
    setNotice(error ? t(error, { day: day(next) }) : "");
    if (change.draft) onChange(change.draft);
  }

  function apply(remove = false) {
    if (!selection || disabled) return;
    const change = remove ? editor.changeInterval(selection.original, null) : result;
    if (change?.draft) onChange(change.draft);
    setSelection(null);
  }

  return (
    <div className="nx-hours-calendar" role="group" aria-label={t("grid.busy")}>
      <div ref={container} aria-hidden />
      {plan && <>
        <div className="nx-grid-nav">
          <button type="button" className="nx-icon-btn" disabled={week === 0 && (!compact || page === 0)}
            aria-label={t(compact ? "grid.previous" : "grid.previousWeek")} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <strong aria-live="polite">{range}</strong>
          <button type="button" className="nx-icon-btn" aria-label={t(compact ? "grid.next" : "grid.nextWeek")}
            onClick={() => step(1)}><ChevronRight size={18} /></button>
        </div>
        {failed ? <p role="alert">{t("grid.failed")} <Btn size="sm" variant="secondary" onClick={() => {
          void visits.refetch(); void timeOff.refetch();
        }}>{t("grid.retry")}</Btn></p> : loading ? <p role="status">{t("grid.load")}</p> : null}
      </>}
      {(!plan || (!failed && !loading)) && <>
        <div className="nx-grid-tools">
          {plan && <Btn size="sm" variant="secondary" disabled={blocked}
            onClick={() => onTimeOff({ date: firstVisible < today ? today : firstVisible })}>
            {t("grid.block")}
          </Btn>}
          <CalendarColors saved={saved} draft={draft} setDraft={setDraft} queryKey={preference.queryKey} dark={dark} />
          <button type="button" className="nx-grid-expand" aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}>{t(expanded ? "grid.compact" : "grid.fullDay")}</button>
          {week > 0 && <button type="button" className="nx-grid-expand" onClick={() => navigate(0)}>{t("grid.current")}</button>}
        </div>
        {plan && <div className="nx-grid-key">
          {calendarKinds.map(kind =>
            <span key={kind}><i aria-hidden style={{ backgroundColor: colors[kind].accent }} />{t(`grid.${kind}`)}</span>)}
        </div>}
        {plan && warningDate && <p className="nx-grid-note" role="status">
          {dateLabel(warningDate)} · {t(plan.conflict ? "grid.conflict" : "grid.outside")}
        </p>}
        <p className="nx-muted nx-grid-hint">{t(plan ? editor.dirty ? "grid.draft" : "grid.read" : "grid.hint")}</p>
        {compact && !plan && (
          <div className="nx-grid-nav">
            <button type="button" className="nx-icon-btn" disabled={!page} aria-label={t("grid.previous")}
              onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button>
            <strong aria-live="polite">
              {gridDate(page * 2).toLocaleDateString(locale, { weekday: "short" })} – {gridDate(page * 2 + 2).toLocaleDateString(locale, { weekday: "short" })}
            </strong>
            <button type="button" className="nx-icon-btn" disabled={page === 2} aria-label={t("grid.next")}
              onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button>
          </div>
        )}
        {notice && <p role="alert" className="nx-error">{notice}</p>}
        <div className="nx-work-days">
          {Array.from({ length: compact ? 3 : 7 }, (_, index) => {
            const date = gridDate((compact ? page * 2 : 0) + index);
            const minutes = intervals.reduce((sum, slot) => slot.dayOfWeek === date.getDay()
              ? sum + (minutesBetween(slot.startTime, slot.endTime) ?? 0) : sum, 0);
            return (
              <div className="nx-work-day" key={date.getDay()}>
                <strong>{date.toLocaleDateString(locale, { weekday: "short" })}</strong>
                <small>{plan ? Number(dates[apiDayToUi(date.getDay())]!.slice(-2)) : hoursLabel(minutes) || "–"}</small>
              </div>
            );
          })}
        </div>
        {compact !== undefined && <FullCalendar
          key={compact ? page : "week"}
          plugins={plugins}
          colorScheme={dark ? "dark" : "light"}
          locale={locale}
          initialDate={gridDate(compact ? page * 2 : 0)}
          initialView={compact ? "three" : "timeGridWeek"}
          views={{ three: { type: "timeGrid", duration: { days: 3 } } }}
          firstDay={1}
          headerToolbar={false}
          // FullCalendar uses the title as the table label. Keep the template week out of it.
          titleFormat={() => plan ? range : t("grid.busy")}
          dayHeaders={false}
          allDaySlot={false}
          height="auto"
          eventClass="nx-work-block"
          slotMinHeight={22}
          slotEventOverlap={false}
          slotHeaderInnerClass="nx-work-clock"
          slotMinTime={fromMinutes(start)}
          slotMaxTime={end === 1440 ? "24:00" : fromMinutes(end)}
          slotDuration="00:30:00"
          snapDuration="00:15:00"
          slotHeaderFormat={locale.startsWith("fr")
            ? { hour: "2-digit", minute: "2-digit", hour12: false } : { hour: "numeric", hour12: true }}
          events={intervals.map((slot, id) => ({
            id: String(id), ...gridRange(slot),
            color: colors[plan?.blocks[id]?.kind ?? "working"].background,
            contrastColor: colors[plan?.blocks[id]?.kind ?? "working"].text,
            title: plan ? t(`grid.${plan.blocks[id]!.kind}`) + " " + dateLabel(plan.blocks[id]!.date) + " " + blockTime(plan.blocks[id]!)
              : day(slot) + " " + slotTime(slot),
          }))}
          eventContent={({ event }) => {
            const slot = intervals[Number(event.id)];
            const block = plan?.blocks[Number(event.id)];
            if (block) {
              const Icon = blockIcons[block.kind];
              return (
                <span className="nx-work-label" data-kind={block.kind} style={{ borderColor: colors[block.kind].accent }}>
                  <b>{t(`grid.${block.kind}`)}</b>
                  <Icon size={13} aria-hidden />
                  {block.untimed ? blockTime(block) : <>{gridClock(block.startTime, locale)}<span> – </span>{gridClock(block.endTime, locale)}</>}
                </span>
              );
            }
            return slot ? <span className="nx-work-label" style={{ borderColor: colors.working.accent }}>{gridClock(slot.startTime, locale)}<span> – </span>{gridClock(slot.endTime, locale)}</span> : null;
          }}
          editable={!disabled}
          eventResizableFromStart
          eventDrop={move}
          eventResize={move}
          selectable={!disabled}
          selectMirror={false}
          selectMinDistance={5}
          selectLongPressDelay={350}
          selectAllow={({ start, end }) => !!gridInterval(start, end)}
          select={(info) => {
            info.view.calendar.unselect();
            edit(null, gridInterval(info.start, info.end));
          }}
          dateClick={({ date }) => edit(null, gridInterval(date))}
          eventClick={({ event }) => {
            const slot = intervals[Number(event.id)];
            if (plan) openPreview(plan.blocks[Number(event.id)]);
            else if (slot) edit(slot, slot);
          }}
        />}
      </>}
      {detail && <Dialog open onOpenChange={() => setDetail(null)} size="sm"
        footer={detail.bookingId && <LinkBtn href={`/dashboard/bookings/${detail.bookingId}`}
          external={editor.dirty}>{t(editor.dirty ? "grid.openTab" : "grid.openBooking")}</LinkBtn>}
        title={t(`grid.${detail.kind}`) + " · " + dateLabel(detail.date)}>
        <strong>{blockTime(detail)}{detail.name ? " · " + detail.name : ""}</strong>
        <p className="nx-muted">{t(detail.outside ? "grid.outside" : "protected")}</p>
      </Dialog>}
      {selection && (
        <Dialog open onOpenChange={() => setSelection(null)} size="sm"
          title={t("grid.edit", { day: day(selection.value) })}
          footer={<>
            {selection.original && <Btn variant="secondary" disabled={disabled}
              onClick={() => apply(true)}>{t("grid.remove")}</Btn>}
            <Btn disabled={disabled || !result?.draft} onClick={() => apply()}>{t("grid.apply")}</Btn>
          </>}>
          <p className="nx-muted">{t("grid.weekly")}</p>
          <div className="nx-hours-times">
            {(["start", "end"] as const).map((field) => {
              const value = field === "start" ? selection.value.startTime : selection.value.endTime;
              return <label key={field}>{t(field)}
                <Input type="time" value={value === "24:00" ? "00:00" : value} step={60}
                  onChange={({ target }) => edit(selection.original, {
                    ...selection.value, [field + "Time"]: field === "end" && target.value === "00:00" ? "24:00" : target.value,
                  })} />
              </label>;
            })}
          </div>
          {issue && <p className="nx-error" role="alert">{t(issue, { day: day(selection.value) })}</p>}
        </Dialog>
      )}
    </div>
  );
}
