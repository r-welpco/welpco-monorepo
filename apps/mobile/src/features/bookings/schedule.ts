/**
 * Booking schedule math and formatting. Pure (no React), so it is unit tested.
 *
 * Booking dates and times are wall-clock values in the booking's own time
 * zone (`timezoneName`, e.g. "America/Toronto"). We show them as stored, and
 * only convert to an instant when comparing with "now" (late cancellation).
 */
import { bookingWindowEnded, parseBookingClock, parseDateOnly, zonedStartMs, type BookingWindow } from "@welpco/domain";

export { timeZoneOffsetMs, zonedStartMs } from "@welpco/domain";

/** Hours before the start inside which a customer cancellation may be charged (BFF FREE_CANCELLATION_HOURS). */
export const FREE_CANCELLATION_HOURS = 24;

export type ScheduledBooking = BookingWindow;

export function showPastDate(booking: ScheduledBooking, now = Date.now()): boolean {
  return bookingWindowEnded(booking, now);
}

/** Start instant of a booking (epoch ms), or null when unscheduled. */
export function bookingStartMs(booking: ScheduledBooking): number | null {
  return zonedStartMs(booking.scheduledDate, booking.scheduledStartTime, booking.timezoneName);
}

/**
 * True when cancelling now may charge the one-hour hold as a late fee: the
 * customer cancels a non-pending booking less than 24 hours before the start
 * (and the start hasn't passed). Mirrors the BFF's `isLateCancellation`.
 */
export function isLateCancellation(booking: ScheduledBooking, now: number = Date.now()): boolean {
  if (booking.status === "pending") return false;
  const start = bookingStartMs(booking);
  if (start === null) return false;
  const hoursUntil = (start - now) / 3_600_000;
  return hoursUntil >= 0 && hoursUntil < FREE_CANCELLATION_HOURS;
}

/** Calendar date ("YYYY-MM-DD") for display, e.g. "Thu, Nov 12" (short) or "Thursday, November 12, 2026" (long). */
export function formatBookingDate(
  dateIso: string | null | undefined,
  locale: string,
  style: "short" | "long" = "short",
): string | null {
  const date = parseDateOnly(dateIso);
  if (!date) return null;
  const options: Intl.DateTimeFormatOptions =
    style === "long"
      ? { weekday: "long", month: "long", day: "numeric", year: "numeric" }
      : { weekday: "short", month: "short", day: "numeric" };
  // Show the year on short dates only when it isn't this year.
  if (style === "short" && date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(locale, options).format(date);
}

/** "14:30" → "2:30 p.m." / "14 h 30", as the locale writes it. Null when malformed. */
export function formatClock(time: string | null | undefined, locale: string): string | null {
  const clock = parseBookingClock(time);
  if (!clock) return null;
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, 0, 1, clock.h % 24, clock.m)),
  );
}

/** "2:00 – 5:00 p.m." style range; start only when the end is missing. */
export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
  locale: string,
): string | null {
  const a = formatClock(start, locale);
  if (!a) return null;
  const b = formatClock(end, locale);
  return b ? `${a} – ${b}` : a;
}

/** Hours and minutes of a duration, e.g. 150 → { hours: 2, minutes: 30 }. */
export function splitDuration(totalMinutes: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.round(totalMinutes));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}

/** An instant (ISO string) as a short date and time in the booking's zone, e.g. "Nov 12, 2:04 p.m.". */
export function formatInstant(
  iso: string | null | undefined,
  locale: string,
  timeZone?: string | null,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, { ...options, ...(timeZone ? { timeZone } : {}) }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, options).format(date);
  }
}

/** An instant's time of day only, e.g. "2:04 p.m.". */
export function formatInstantTime(iso: string | null | undefined, locale: string, timeZone?: string | null): string | null {
  return formatInstant(iso, locale, timeZone, { hour: "numeric", minute: "2-digit" });
}

/** Localized long zone name, e.g. "Eastern Time" / "heure de l’Est"; falls back to the IANA id. */
export function timeZoneLabel(timeZone: string | null | undefined, locale: string): string | null {
  if (!timeZone) return null;
  try {
    const parts = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "longGeneric" }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
  } catch {
    return timeZone.replace(/_/g, " ");
  }
}

/** The device's IANA zone, when Intl knows it. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}
