import { toMinutes } from "@welpco/domain";

/** A Monday, used to derive localized weekday names (Monday-first, like the BFF). */
const MONDAY = new Date(2024, 0, 1, 12);

/** Localized weekday names, Monday → Sunday. */
export function weekdayNames(locale: string, width: "short" | "long"): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width });
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(MONDAY);
    day.setDate(MONDAY.getDate() + i);
    const name = format.format(day);
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  });
}

/** "13:30" → "1:30 PM" (en) / "13 h 30" (fr-CA). Returns the input when it isn't a time. */
export function formatClockTime(time: string, locale: string): string {
  const minutes = toMinutes(time);
  if (minutes === null) return time;
  const date = new Date(2024, 0, 1, Math.floor(minutes / 60) % 24, minutes % 60);
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date);
}

export function formatTimeRange(start: string, end: string, locale: string): string {
  return `${formatClockTime(start, locale)} – ${formatClockTime(end, locale)}`;
}

/** Monday-first index (0 = Monday) of `date`'s weekday. */
export function mondayFirstIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/**
 * Days a welper is available, as a short phrase: "Every day", or a list of
 * short weekday names. Null when no day is set.
 */
export function availableDaysSummary(
  days: readonly boolean[] | null | undefined,
  locale: string,
  everyDayLabel: string,
): string | null {
  if (!days || days.length === 0) return null;
  const on = days.slice(0, 7).map(Boolean);
  if (on.every(Boolean) && on.length === 7) return everyDayLabel;
  const names = weekdayNames(locale, "short");
  const picked = names.filter((_, i) => on[i]);
  return picked.length ? picked.join(", ") : null;
}

/** Whole-hour rate for compact chips, e.g. 30 → "$30" (en) / "30 $" (fr). */
export function formatCadWhole(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale.startsWith("fr") ? "fr-CA" : "en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(amount);
}

type RelativeUnit = "day" | "week" | "month" | "year";

/** Pick the largest sensible unit for a past date: "2 weeks ago" rather than "15 days ago". */
export function relativeUnit(from: Date, now: Date): { value: number; unit: RelativeUnit } {
  const days = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 86_400_000));
  if (days < 7) return { value: -days, unit: "day" };
  if (days < 30) return { value: -Math.floor(days / 7), unit: "week" };
  if (days < 365) return { value: -Math.floor(days / 30), unit: "month" };
  return { value: -Math.floor(days / 365), unit: "year" };
}

/**
 * "3 weeks ago" / "il y a 3 semaines". Falls back to a medium date where
 * Intl.RelativeTimeFormat is unavailable, or for invalid input returns "".
 */
export function formatRelativeDate(iso: string, locale: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (typeof Intl.RelativeTimeFormat === "function") {
    const { value, unit } = relativeUnit(date, now);
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(value, unit);
  }
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

/** Lowest hourly rate among offerings, or null when there are none. */
export function lowestRate(offerings: ReadonlyArray<{ hourlyRate: number }>): number | null {
  const rates = offerings.map((o) => o.hourlyRate).filter((r) => Number.isFinite(r) && r > 0);
  return rates.length ? Math.min(...rates) : null;
}
