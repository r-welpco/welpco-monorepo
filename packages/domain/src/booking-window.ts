import { isUpcomingBooking } from "./booking-status";
import { parseDateOnly, todayLocalIso } from "./date-only";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const CLOCK = /^(\d{1,2}):(\d{2})/;

export function parseBookingClock(time: string | null | undefined): { h: number; m: number } | null {
  const match = time ? CLOCK.exec(time.trim()) : null;
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || (h === 24 && m !== 0) || m > 59) return null;
  return { h, m };
}

/** Offset (ms) of `timeZone` from UTC at `utcMs`; throws for an unknown zone. */
export function timeZoneOffsetMs(timeZone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * The instant (epoch ms) of a wall-clock date and time in `timeZone`. Falls
 * back to the device zone when the zone is missing or unknown. Null when the
 * date or time is malformed.
 */
export function zonedStartMs(
  dateIso: string | null | undefined,
  time: string | null | undefined,
  timeZone: string | null | undefined,
): number | null {
  const date = dateIso ? DATE_ONLY.exec(dateIso) : null;
  const clock = parseBookingClock(time);
  if (!date || !clock) return null;
  const [y, mo, d] = [Number(date[1]), Number(date[2]) - 1, Number(date[3])];
  if (timeZone) {
    try {
      const guess = Date.UTC(y, mo, d, clock.h, clock.m);
      // Two passes settle the offset around DST changes.
      const first = guess - timeZoneOffsetMs(timeZone, guess);
      return guess - timeZoneOffsetMs(timeZone, first);
    } catch {
      // Unknown zone: fall through to the device zone.
    }
  }
  return new Date(y, mo, d, clock.h, clock.m).getTime();
}

export interface BookingWindow {
  status: string;
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime?: string | null;
  timezoneName?: string | null;
}

/** Calendar context only. Never infer completion or cancellation from the clock. */
export function bookingWindowEnded(booking: BookingWindow, now: number): boolean {
  if (booking.status !== "pending" && booking.status !== "accepted") return false;
  const { scheduledDate, scheduledEndTime, timezoneName } = booking;
  if (!parseDateOnly(scheduledDate)) return false;
  // An unspecific end time keeps the appointment visible through the service day.
  const end = zonedStartMs(scheduledDate, scheduledEndTime, timezoneName)
    ?? zonedStartMs(scheduledDate, "24:00", timezoneName);
  return end !== null && now >= end;
}

/** The API refuses to accept a request once its start time has passed; hide the button then. */
export function requestStarted(booking: BookingWindow, now: number): boolean {
  if (booking.status !== "pending") return false;
  const start = zonedStartMs(booking.scheduledDate, booking.scheduledStartTime, booking.timezoneName);
  return (start !== null && now >= start) || bookingWindowEnded(booking, now);
}

/** Calendar day at the service location, even when the customer is travelling. */
export function serviceTodayIso(timeZone: string | null | undefined, now: number): string {
  if (timeZone) {
    try {
      return new Date(now + timeZoneOffsetMs(timeZone, now)).toISOString().slice(0, 10);
    } catch {
      // Use the same fallback as zonedStartMs.
    }
  }
  return todayLocalIso(new Date(now));
}

export function isServiceToday(booking: BookingWindow, now: number): boolean {
  return booking.scheduledDate === serviceTodayIso(booking.timezoneName, now);
}

/** Home surfaces use the same chronological order, with live work first. */
export function upcomingAppointments<T extends BookingWindow>(bookings: readonly T[], now: number): T[] {
  return bookings
    .filter((booking) => isUpcomingBooking(booking) && !bookingWindowEnded(booking, now))
    .map((booking) => ({
      booking,
      start: booking.status === "in_progress"
        ? -Infinity
        : zonedStartMs(booking.scheduledDate, booking.scheduledStartTime ?? "00:00", booking.timezoneName),
    }))
    .filter((item): item is { booking: T; start: number } => item.start !== null)
    .sort((a, b) => a.start - b.start)
    .map(({ booking }) => booking);
}

/** Split only open bookings. A late check-out is still live and an elapsed request stays open. */
export function openVisitSections<T extends BookingWindow>(bookings: readonly T[], now: number) {
  const live: T[] = [];
  const scheduled: T[] = [];
  const earlier: T[] = [];
  const start = (b: T) => zonedStartMs(b.scheduledDate, b.scheduledStartTime ?? "00:00", b.timezoneName);
  for (const booking of bookings) {
    if (!isUpcomingBooking(booking)) continue;
    if (booking.status === "in_progress") live.push(booking);
    else if (bookingWindowEnded(booking, now)) earlier.push(booking);
    else scheduled.push(booking);
  }
  scheduled.sort((a, b) => (start(a) ?? Infinity) - (start(b) ?? Infinity));
  earlier.sort((a, b) => (start(b) ?? 0) - (start(a) ?? 0));
  return { live, scheduled, earlier };
}
