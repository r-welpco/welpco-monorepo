/** Date and time-window search filter, kept in the URL as `date`, `startTime`, `endTime`. */
export interface WhenFilter {
  date: string;
  startTime: string;
  endTime: string;
}

export type WhenFilterError = "incomplete" | "order";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Reads the filter from URL params, dropping anything malformed. */
export function readWhenFilter(searchParams: { get(name: string): string | null }): WhenFilter {
  const date = searchParams.get("date") ?? "";
  const startTime = searchParams.get("startTime") ?? "";
  const endTime = searchParams.get("endTime") ?? "";
  if (!DATE_RE.test(date)) return { date: "", startTime: "", endTime: "" };
  return {
    date,
    startTime: TIME_RE.test(startTime) ? startTime : "",
    endTime: TIME_RE.test(endTime) ? endTime : "",
  };
}

/** A time window needs both ends, in order. Null when there is nothing to fix. */
export function whenFilterError(filter: WhenFilter): WhenFilterError | null {
  if (!filter.date || (!filter.startTime && !filter.endTime)) return null;
  if (!filter.startTime || !filter.endTime) return "incomplete";
  return filter.endTime > filter.startTime ? null : "order";
}

/** Search API params: the date alone, or the date with a complete window. */
export function whenFilterParams(filter: WhenFilter): { date?: string; startTime?: string; endTime?: string } {
  if (!filter.date) return {};
  if (filter.startTime && filter.endTime && whenFilterError(filter) === null) {
    return { date: filter.date, startTime: filter.startTime, endTime: filter.endTime };
  }
  return { date: filter.date };
}

/** Today as `YYYY-MM-DD` in the browser's time zone (the earliest date worth searching). */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
