/** Date arithmetic for recurring bookings. Dates are plain `YYYY-MM-DD` strings. */

/** How far ahead visits are created. */
export const SERIES_HORIZON_DAYS = 28;
/** The customer confirms the series again after this long. */
export const SERIES_CONFIRM_DAYS = 91;
/** The confirmation reminder goes out this long before the limit. */
export const SERIES_CONFIRM_REMINDER_DAYS = 14;
/** A new Welper rate applies to visits further away than this. */
export const SERIES_RATE_NOTICE_DAYS = 14;
export const SERIES_MAX_VISITS = 52;

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtc(date: string): number {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return Date.UTC(year, (month ?? 1) - 1, day ?? 1);
}

export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** Today's date where the service takes place. */
export function todayIn(timeZone: string | null | undefined, now: Date = new Date()): string {
  try {
    if (timeZone) {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
          .formatToParts(now)
          .map((part) => [part.type, part.value]),
      );
      return `${parts.year}-${parts.month}-${parts.day}`;
    }
  } catch {
    // Fall through to UTC.
  }
  return now.toISOString().slice(0, 10);
}

export interface SeriesPattern {
  startDate: string;
  intervalWeeks: number;
  endDate?: string | null;
  maxVisits?: number | null;
}

/**
 * Every date of the pattern from `from` to `through`, both included. The first
 * visit is index 0 and counts towards `maxVisits`.
 */
export function seriesDates(pattern: SeriesPattern, from: string, through: string): string[] {
  const step = Math.max(1, pattern.intervalWeeks) * 7;
  const start = pattern.startDate.slice(0, 10);
  const last = pattern.endDate && pattern.endDate < through ? pattern.endDate.slice(0, 10) : through;
  const limit = Math.min(pattern.maxVisits ?? SERIES_MAX_VISITS, SERIES_MAX_VISITS * 2);
  const firstIndex = Math.max(0, Math.ceil(daysBetween(start, from) / step));
  const out: string[] = [];
  for (let index = firstIndex; index < limit; index += 1) {
    const date = addDays(start, index * step);
    if (date > last) break;
    out.push(date);
  }
  return out;
}

/** True when the pattern still has a date after `after`. */
export function seriesContinuesAfter(pattern: SeriesPattern, after: string): boolean {
  return seriesDates(pattern, addDays(after, 1), addDays(after, 366)).length > 0;
}
