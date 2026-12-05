/**
 * Booking schedule math for the redesigned screens. Booking dates and times
 * are wall-clock values in the booking's own time zone; they are converted to
 * an instant only to compare with "now".
 */

/** Hours before the start inside which a customer cancellation may be charged (BFF FREE_CANCELLATION_HOURS). */
const FREE_CANCELLATION_HOURS = 24;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const CLOCK = /^(\d{1,2}):(\d{2})/;

/** Offset (ms) of `timeZone` from UTC at `utcMs`; throws for an unknown zone. */
function timeZoneOffsetMs(timeZone: string, utcMs: number): number {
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
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

export interface ScheduledBooking {
  status: string;
  scheduledDate?: string | null;
  scheduledStartTime?: string | null;
  timezoneName?: string | null;
}

/**
 * Start instant of a booking (epoch ms), or null when it has no usable date
 * and time. Falls back to the browser's zone when the booking's zone is
 * missing or unknown.
 */
export function bookingStartMs(booking: ScheduledBooking): number | null {
  const date = booking.scheduledDate ? DATE_ONLY.exec(booking.scheduledDate) : null;
  const clock = booking.scheduledStartTime ? CLOCK.exec(booking.scheduledStartTime.trim()) : null;
  if (!date || !clock) return null;
  const [y, mo, d] = [Number(date[1]), Number(date[2]) - 1, Number(date[3])];
  const [h, m] = [Number(clock[1]), Number(clock[2])];
  if (h > 24 || m > 59) return null;
  if (booking.timezoneName) {
    try {
      const guess = Date.UTC(y, mo, d, h, m);
      // Two passes settle the offset around daylight-saving changes.
      const first = guess - timeZoneOffsetMs(booking.timezoneName, guess);
      return guess - timeZoneOffsetMs(booking.timezoneName, first);
    } catch {
      // Unknown zone: fall through to the browser's zone.
    }
  }
  return new Date(y, mo, d, h, m).getTime();
}

/**
 * True when a customer cancelling now may be charged the late fee: the
 * booking is past "pending" and starts in less than 24 hours (and has not
 * started yet). Mirrors the BFF rule; the fee never applies to welpers.
 */
export function isLateCancellation(booking: ScheduledBooking, now: number = Date.now()): boolean {
  if (booking.status === "pending") return false;
  const start = bookingStartMs(booking);
  if (start === null) return false;
  const hoursUntil = (start - now) / 3_600_000;
  return hoursUntil >= 0 && hoursUntil < FREE_CANCELLATION_HOURS;
}
