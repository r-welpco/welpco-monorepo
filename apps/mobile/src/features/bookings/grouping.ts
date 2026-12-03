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

export type Countdown = { kind: "today" } | { kind: "tomorrow" } | { kind: "days"; days: number };

function dayNumber(dateIso: string | null | undefined): number | null {
  const match = dateIso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso) : null;
  if (!match) return null;
  return Math.round(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000);
}

/** Calendar days from `todayIso` to the booking's date. Null when unscheduled or already past. */
export function daysUntil(scheduledDate: string | null | undefined, todayIso: string): number | null {
  const day = dayNumber(scheduledDate);
  const today = dayNumber(todayIso);
  if (day === null || today === null || day < today) return null;
  return day - today;
}

/** "Today", "Tomorrow" or "In N days" for a booking's date. */
export function bookingCountdown(scheduledDate: string | null | undefined, todayIso: string): Countdown | null {
  const days = daysUntil(scheduledDate, todayIso);
  if (days === null) return null;
  return days === 0 ? { kind: "today" } : days === 1 ? { kind: "tomorrow" } : { kind: "days", days };
}

/** Upcoming bookings further out than this many days go under "Later". */
export const SOON_DAYS = 7;

export type UpcomingRow<T> = { type: "header"; id: "soon" | "later" } | { type: "booking"; booking: T };

/**
 * Upcoming bookings as list rows, split into "this week" and "later" with a
 * header each. No headers when everything falls on one side.
 */
export function upcomingRows<T extends Pick<BookingItem, "scheduledDate">>(upcoming: readonly T[], todayIso: string): UpcomingRow<T>[] {
  const isSoon = (booking: T) => {
    const days = daysUntil(booking.scheduledDate, todayIso);
    // A date already past is still "upcoming" while the job runs: keep it on top.
    return booking.scheduledDate ? days === null || days < SOON_DAYS : false;
  };
  const soon = upcoming.filter(isSoon);
  const later = upcoming.filter((booking) => !isSoon(booking));
  const rows = (list: readonly T[]): UpcomingRow<T>[] => list.map((booking) => ({ type: "booking", booking }));
  if (soon.length === 0 || later.length === 0) return rows(upcoming);
  return [{ type: "header", id: "soon" }, ...rows(soon), { type: "header", id: "later" }, ...rows(later)];
}
