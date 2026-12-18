"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { weeklyHoursForDate, type WeeklyHoursSchedule } from "@welpco/domain";

import { formatClock } from "@/components/next/lib/clock";

import "./when-picker.css";

const DAYS_AHEAD = 14;
const DURATIONS = [1, 2, 3, 4] as const;
const DEFAULT_STARTS = Array.from({ length: 12 }, (_, index) => `${String(8 + index).padStart(2, "0")}:00`);

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function toMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function toTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

/**
 * The next two weeks as one row of day chips. With a Welper's weekly hours,
 * the days they do not work are greyed out. The date field stays on the form
 * for any other day.
 */
export function DayChips({
  openings,
  today,
  value,
  onChange,
  schedule,
}: {
  value: string;
  onChange: (iso: string) => void;
  openings?: { date: string; starts: string[] }[];
  today?: string;
  /** Leave out when no Welper is chosen yet: every day is open. */
  schedule?: WeeklyHoursSchedule;
}) {
  const t = useTranslations("next.shell.when");
  const locale = useLocale();
  const days = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const full = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" });
    const month = new Intl.DateTimeFormat(locale, { month: "short" });
    const start = new Date();
    return Array.from({ length: DAYS_AHEAD }, (_, index) => {
      const entry = openings?.[index];
      const date = entry ? new Date(entry.date + "T12:00:00") : new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const iso = isoDay(date);
      return {
        iso,
        top: (today ? iso === today : index === 0) ? t("today") : weekday.format(date).replace(".", ""),
        day: date.getDate(),
        month: month.format(date).replace(".", ""),
        label: full.format(date),
        open: entry ? entry.starts.length > 0 : schedule ? weeklyHoursForDate(schedule, iso).length > 0 : true,
      };
    });
  }, [locale, schedule, t, openings, today]);

  return (
    <div className="nx-when-days" role="group" aria-label={t("pickDay")}>
      {days.map((day) => (
        <button
          key={day.iso}
          type="button"
          className="nx-when-day"
          aria-pressed={value === day.iso}
          aria-label={day.open ? day.label : t("dayOff", { day: day.label })}
          disabled={!day.open}
          onClick={() => onChange(day.iso)}
        >
          <span className="nx-when-day-top">{day.top}</span>
          <span className="nx-when-day-num">{day.day}</span>
          <span className="nx-when-day-month">{day.month}</span>
        </button>
      ))}
    </div>
  );
}

/** Whole-hour start times inside the Welper's hours on the chosen day. */
export function StartChips({
  date,
  schedule,
  value,
  onChange,
}: {
  date: string;
  /** Leave out, or pass hours with no slots at all, to offer the usual daytime starts. */
  schedule?: WeeklyHoursSchedule;
  value: string;
  onChange: (time: string) => void;
}) {
  const t = useTranslations("next.shell.when");
  const locale = useLocale();
  const starts = useMemo(() => {
    const out: string[] = [];
    // A Welper who works by request has no set hours: offer the daytime.
    const hasHours = !!schedule && schedule.some((day) => day.slots.length > 0);
    if (!hasHours) return DEFAULT_STARTS;
    for (const slot of weeklyHoursForDate(schedule, date)) {
      const from = toMinutes(slot.startTime);
      let to = toMinutes(slot.endTime);
      if (from === null || to === null) continue;
      if (to === 0 && from > 0) to = 24 * 60;
      // Leave room for the one-hour minimum before the slot ends.
      for (let at = Math.ceil(from / 60) * 60; at + 60 <= to; at += 60) {
        const time = toTime(at);
        if (!out.includes(time)) out.push(time);
      }
    }
    return out.sort();
  }, [schedule, date]);

  if (starts.length === 0) return null;
  return (
    <div className="nx-when-row" role="group" aria-label={t("pickStart")}>
      <span className="nx-when-row-label">{t("pickStart")}</span>
      <div className="nx-when-chips">
        {starts.map((time) => (
          <button
            key={time}
            type="button"
            className="nx-chip nx-when-chip"
            aria-pressed={value.slice(0, 5) === time}
            onClick={() => onChange(time)}
          >
            {formatClock(time, locale)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One tap for the usual lengths; the end time field covers anything else. */
export function DurationChips({
  start,
  end,
  onChange,
}: {
  start: string;
  end: string;
  onChange: (end: string) => void;
}) {
  const t = useTranslations("next.shell.when");
  const from = toMinutes(start);
  const to = toMinutes(end);
  if (from === null) return null;
  const current = to !== null ? to - from : null;
  return (
    <div className="nx-when-row" role="group" aria-label={t("howLong")}>
      <span className="nx-when-row-label">{t("howLong")}</span>
      <div className="nx-when-chips">
        {DURATIONS.filter((hours) => from + hours * 60 < 24 * 60).map((hours) => (
          <button
            key={hours}
            type="button"
            className="nx-chip nx-when-chip"
            aria-pressed={current === hours * 60}
            onClick={() => onChange(toTime(from + hours * 60))}
          >
            {t("hours", { count: hours })}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The date and time fields, folded away under the chips for anything they do not cover. */
export function ExactWhen({ forceOpen, children }: { forceOpen?: boolean; children: ReactNode }) {
  const t = useTranslations("next.shell.when");
  const [open, setOpen] = useState(false);
  return (
    <details
      className="nx-when-exact"
      open={open || forceOpen}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{t("exact")}</summary>
      <div className="nx-when-exact-body">{children}</div>
    </details>
  );
}
