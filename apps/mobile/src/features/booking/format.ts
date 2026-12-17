import { parseDateOnly, toMinutes } from "@welpco/domain";
import { dateLocale, useLocale } from "@/i18n";

/** Region-qualified locale for dates and times ("en-CA", "fr-CA"). */
export function useDateLocale(): string {
  return dateLocale(useLocale());
}

/** "HH:mm" → "2:30 p.m." / "14 h 30". Empty when invalid. */
export function formatTimeOfDay(time: string | null | undefined, locale: string): string {
  const minutes = toMinutes(time);
  if (minutes === null) return "";
  const d = new Date(2000, 0, 1, Math.floor(minutes / 60) % 24, minutes % 60);
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(d);
}

export function formatTimeRange(start: string, end: string, locale: string): string {
  return `${formatTimeOfDay(start, locale)} – ${formatTimeOfDay(end, locale)}`;
}

/** "Monday, November 9" / "lundi 9 novembre". */
export function formatBookingDate(dateIso: string | null | undefined, locale: string): string {
  const date = parseDateOnly(dateIso);
  if (!date) return "";
  return new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" }).format(date);
}

/** "Monday" / "lundi". */
export function formatWeekday(dateIso: string | null | undefined, locale: string): string {
  const date = parseDateOnly(dateIso);
  if (!date) return "";
  return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date);
}

export function visitLabel(visit: { date?: string | null; startTime?: string | null; endTime?: string | null }, locale: string) {
  if (!visit.date) return "";
  return [formatBookingDate(visit.date, locale),
    visit.startTime && visit.endTime ? formatTimeRange(visit.startTime, visit.endTime, locale) : null,
  ].filter(Boolean).join(" · ");
}
