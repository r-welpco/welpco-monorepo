/**
 * When a Welper can check in (BFF: 60 minutes before the scheduled start).
 * Pure and tested; screens tick `now` so the button flips live.
 */
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { bookingStartMs } from "@/features/bookings/schedule";

/** Check-in opens this long before the scheduled start (BFF SERVICE_START_EARLY_WINDOW_MINUTES). */
export const CHECK_IN_EARLY_MINUTES = 60;

type CheckInBooking = Pick<
  BookingItem,
  "status" | "availableActions" | "checkInAvailableAt" | "scheduledDate" | "scheduledStartTime" | "timezoneName"
>;

export type CheckInWindow =
  | { state: "open" }
  | { state: "opensLater"; opensAt: number }
  /** No usable schedule: the BFF would answer BOOKING_SCHEDULE_UNAVAILABLE. */
  | { state: "unavailable" };

/** When check-in opens (epoch ms): the BFF's `checkInAvailableAt`, else start − 60 min. */
export function checkInOpensAt(booking: CheckInBooking): number | null {
  if (booking.checkInAvailableAt) {
    const ms = new Date(booking.checkInAvailableAt).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  const start = bookingStartMs(booking);
  return start === null ? null : start - CHECK_IN_EARLY_MINUTES * 60_000;
}

/** Check-in state for an accepted job; null for any other status. */
export function checkInWindow(booking: CheckInBooking, now: number = Date.now()): CheckInWindow | null {
  if (booking.status !== "accepted") return null;
  if (booking.availableActions?.includes("check-in")) return { state: "open" };
  const opensAt = checkInOpensAt(booking);
  if (opensAt === null) return { state: "unavailable" };
  return now >= opensAt ? { state: "open" } : { state: "opensLater", opensAt };
}

export function canCheckInNow(booking: CheckInBooking, now: number = Date.now()): boolean {
  return checkInWindow(booking, now)?.state === "open";
}

/** Whole minutes until `at`, rounded up so "in 1 min" shows until it flips. Never negative. */
export function minutesUntil(at: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((at - now) / 60_000));
}
