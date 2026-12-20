/**
 * Days off (availability exceptions) and holidays (W-D4). A single date may be partially blocked. Pure, so it is unit tested.
 */
import { parseDateOnly } from "@welpco/domain";

/** Reason length the BFF accepts. */
export const DAY_OFF_REASON_MAX = 200;

/** API dates arrive as "YYYY-MM-DD", full ISO strings or Dates; keep the calendar date. */
export function toDateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const iso = String(value).slice(0, 10);
  return parseDateOnly(iso) ? iso : null;
}

export interface DayOff {
  id: string;
  startTime?: string;
  endTime?: string;
  start: string;
  /** Same as `start` for a single day. */
  end: string;
  reason: string | null;
}

interface RawException {
  startTime?: string;
  endTime?: string;
  id: string;
  date: string | Date;
  endDate?: string | Date | null;
  available?: boolean;
  reason?: string | null;
}

/** Unavailable exceptions ending today or later, earliest first. */
export function upcomingDaysOff(exceptions: readonly RawException[] | null | undefined, todayIso: string): DayOff[] {
  return (exceptions ?? [])
    .flatMap((exception) => {
      if (exception.available) return [];
      const start = toDateOnly(exception.date);
      if (!start) return [];
      const endRaw = toDateOnly(exception.endDate ?? null);
      const end = endRaw && endRaw > start ? endRaw : start;
      if (end < todayIso) return [];
      return [{ id: exception.id, start, end, startTime: exception.startTime, endTime: exception.endTime, reason: exception.reason?.trim() || null }];
    })
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** Number of calendar days in an inclusive range. */
export function dayCount(start: string, end: string): number {
  const a = parseDateOnly(start);
  const b = parseDateOnly(end);
  if (!a || !b) return 1;
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1);
}

/**
 * Midnight UTC of a calendar date, the shape `addAvailabilityException`
 * expects: it reads the UTC components, so the picked day is preserved.
 */
export function utcDate(dateIso: string): Date {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

export interface DayOffForm {
  start: string | null;
  /** Null for a single day. */
  end: string | null;
  reason: string;
}

export type DayOffError = { field: "start" | "end" | "reason"; code: "required" | "endBeforeStart" | "tooLong" };

export function validateDayOff(form: DayOffForm, range: boolean): DayOffError | null {
  if (!form.start) return { field: "start", code: "required" };
  if (range) {
    if (!form.end) return { field: "end", code: "required" };
    if (form.end < form.start) return { field: "end", code: "endBeforeStart" };
  }
  if (form.reason.trim().length > DAY_OFF_REASON_MAX) return { field: "reason", code: "tooLong" };
  return null;
}

export interface HolidayRow {
  id: string;
  name: string;
  date: string;
  end: string;
  /** The day off covering this holiday, if one exists. */
  dayOffId: string | null;
}

interface RawHoliday {
  id: string;
  name: string;
  date: string | Date;
  endDate?: string | Date | null;
}

/**
 * Upcoming holidays (deduplicated by date and name), each matched to an
 * existing day off covering the entire holiday.
 */
export function holidayRows(
  holidays: readonly RawHoliday[],
  daysOff: readonly DayOff[],
  todayIso: string,
): HolidayRow[] {
  const seen = new Set<string>();
  return holidays
    .flatMap((holiday) => {
      const date = toDateOnly(holiday.date);
      if (!date) return [];
      const endRaw = toDateOnly(holiday.endDate ?? null);
      const end = endRaw && endRaw > date ? endRaw : date;
      if (end < todayIso) return [];
      const key = `${date}|${holiday.name}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const match = daysOff.find((dayOff) => !dayOff.startTime && dayOff.start <= date && dayOff.end >= end);
      return [{ id: holiday.id, name: holiday.name, date, end, dayOffId: match?.id ?? null }];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
