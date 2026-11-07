/**
 * Bookings tab grouping: Upcoming / Past segments (domain status groups) and
 * the "Action needed" items pinned above them. Pure and tested.
 */
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { customerNeedsAction, isPastBooking, isUpcomingBooking } from "@welpco/domain";
import { bookingStartMs } from "./schedule";

export type BookingSegment = "upcoming" | "past";

type GroupBooking = Pick<
  BookingItem,
  | "id"
  | "status"
  | "scheduledDate"
  | "scheduledStartTime"
  | "timezoneName"
  | "createdAt"
  | "paymentPhase"
  | "paymentAuthorizationStatus"
>;

export interface GroupedBookings<T extends GroupBooking> {
  /** Bookings where the customer has to do something (approve a hold or an extra charge). */
  actionNeeded: T[];
  /** Soonest first; unscheduled ones last. */
  upcoming: T[];
  /** Most recent first. */
  past: T[];
}

function sortKey(booking: GroupBooking): number | null {
  return bookingStartMs(booking);
}

function createdMs(booking: GroupBooking): number {
  const ms = new Date(booking.createdAt).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/** Splits loaded bookings for the tab. Pages may overlap while refetching, so ids are de-duplicated. */
export function groupBookings<T extends GroupBooking>(bookings: readonly T[]): GroupedBookings<T> {
  const seen = new Set<string>();
  const unique = bookings.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true)));

  const upcoming = unique.filter(isUpcomingBooking).sort((a, b) => {
    const ka = sortKey(a);
    const kb = sortKey(b);
    if (ka === null && kb === null) return createdMs(b) - createdMs(a);
    if (ka === null) return 1;
    if (kb === null) return -1;
    return ka - kb;
  });

  const past = unique.filter(isPastBooking).sort((a, b) => {
    const ka = sortKey(a) ?? createdMs(a);
    const kb = sortKey(b) ?? createdMs(b);
    return kb - ka;
  });

  const actionNeeded = [...upcoming, ...past].filter((b) => customerNeedsAction(b));
  return { actionNeeded, upcoming, past };
}

/**
 * The list is paged by creation date, so a segment can look short while older
 * pages still hold its bookings. Keep loading until the visible segment has
 * a screenful (or the pages run out).
 */
export function shouldLoadMoreForSegment(visibleCount: number, hasNextPage: boolean, minimum = 8): boolean {
  return hasNextPage && visibleCount < minimum;
}
