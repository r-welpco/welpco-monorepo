/**
 * Welper Requests and Jobs grouping (Phase 3, W-D1). Pure and tested.
 *
 * - Requests: pending bookings, soonest start first.
 * - Jobs › Upcoming: accepted and in-progress, with in-progress pinned.
 * - Jobs › Past: everything that has ended, most recent first.
 */
import { bookingWindowEnded } from "@welpco/domain";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { bookingStartMs } from "@/features/bookings/schedule";

export type JobSegment = "upcoming" | "past";

type GroupJob = Pick<BookingItem, "id" | "status" | "scheduledDate" | "scheduledStartTime" | "timezoneName" | "createdAt">;

const UPCOMING = new Set<string>(["accepted", "in_progress"]);
/** `no_show` isn't in the web "past" tabs, but it has ended, so it belongs here rather than nowhere. */
const PAST = new Set<string>(["completed", "payment_released", "cancelled", "declined", "disputed", "no_show"]);

function createdMs(job: GroupJob): number {
  const ms = new Date(job.createdAt).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/** Pages can overlap while refetching; keep the first copy of each id. */
export function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

/** Soonest start first; unscheduled ones last (newest request first among them). */
function bySoonest(a: GroupJob, b: GroupJob): number {
  const ka = bookingStartMs(a);
  const kb = bookingStartMs(b);
  if (ka === null && kb === null) return createdMs(b) - createdMs(a);
  if (ka === null) return 1;
  if (kb === null) return -1;
  return ka - kb || createdMs(a) - createdMs(b);
}

/** Most recent start first; falls back to when the request came in. */
function byMostRecent(a: GroupJob, b: GroupJob): number {
  return (bookingStartMs(b) ?? createdMs(b)) - (bookingStartMs(a) ?? createdMs(a));
}

/** Current requests by start time, then elapsed requests most recent first. */
export function sortRequests<T extends GroupJob>(bookings: readonly T[], now = Date.now()): T[] {
  const current: T[] = [];
  const earlier: T[] = [];
  for (const job of uniqueById(bookings)) {
    if (job.status !== "pending") continue;
    (bookingWindowEnded(job, now) ? earlier : current).push(job);
  }
  return [...current.sort(bySoonest), ...earlier.sort(byMostRecent)];
}

export interface GroupedJobs<T extends GroupJob> {
  /** Checked in and under way: pinned on top of Upcoming. */
  inProgress: T[];
  /** Accepted, soonest first. */
  upcoming: T[];
  /** Ended, most recent first. */
  past: T[];
}

export function groupJobs<T extends GroupJob>(bookings: readonly T[]): GroupedJobs<T> {
  const unique = uniqueById(bookings);
  const active = unique.filter((b) => UPCOMING.has(b.status)).sort(bySoonest);
  return {
    inProgress: active.filter((b) => b.status === "in_progress"),
    upcoming: active.filter((b) => b.status === "accepted"),
    past: unique.filter((b) => PAST.has(b.status)).sort(byMostRecent),
  };
}

/** How many rows a segment shows (in-progress jobs count toward Upcoming). */
export function segmentCount(groups: GroupedJobs<GroupJob>, segment: JobSegment): number {
  return segment === "upcoming" ? groups.inProgress.length + groups.upcoming.length : groups.past.length;
}
