const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Parses a calendar date ("YYYY-MM-DD") to a local Date at 12:00, so
 * formatting it in any nearby time zone stays on the same day. Returns null
 * for malformed or impossible dates (e.g. "2026-02-30").
 */
export function parseDateOnly(value: string | null | undefined): Date | null {
  const match = value ? DATE_ONLY.exec(value) : null;
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

/** Local calendar date of `date` as "YYYY-MM-DD" (not UTC). */
export function toLocalDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Today's local calendar date as "YYYY-MM-DD" (not UTC). */
export function todayLocalIso(now: Date = new Date()): string {
  return toLocalDateIso(now);
}

/**
 * Monday-first weekday index (0 = Monday … 6 = Sunday) for a "YYYY-MM-DD"
 * date, matching the BFF weekly availability order. Null when invalid.
 */
export function mondayFirstWeekday(dateIso: string): number | null {
  const date = parseDateOnly(dateIso);
  if (!date) return null;
  return (date.getDay() + 6) % 7;
}
