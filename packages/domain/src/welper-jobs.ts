/**
 * Welper job-list helpers shared by web and mobile. Bookings are typed
 * structurally (any `@welpco/api-client` BookingItem fits).
 */

/** The booking fields `welperUpcomingJobs` reads. */
export interface WelperJobLike {
  status: string;
  /** "YYYY-MM-DD" (a full ISO timestamp is also accepted; only the date part is used). */
  scheduledDate?: string | null;
  /** "HH:mm" or "HH:mm:ss". */
  scheduledStartTime?: string | null;
}

/** The booking fields `canCheckInNow` reads. */
export interface CheckInBookingLike {
  status: string;
  /** ISO timestamp from the BFF: check-in opens at this instant. */
  checkInAvailableAt?: string | null;
  /** BFF-computed actions; "check-in" means the server already allows it. */
  availableActions?: readonly string[] | null;
}

/** Sortable "YYYY-MM-DDTHH:mm" key in the booking's own wall-clock time; null when unscheduled. */
function scheduledStartKey(job: WelperJobLike): string | null {
  const date = job.scheduledDate?.slice(0, 10);
  if (!date) return null;
  const time = job.scheduledStartTime?.slice(0, 5) || "00:00";
  return `${date}T${time}`;
}

/**
 * The welper's open jobs: `in_progress` first, then `accepted`, each ordered
 * by scheduled start (earliest first, unscheduled last).
 *
 * `now` is accepted for callers that pass a clock but does not filter:
 * an accepted job whose start has passed still needs the welper (late
 * check-in is supported), so it stays in the list.
 */
export function welperUpcomingJobs<T extends WelperJobLike>(
  bookings: readonly T[],
  _now?: Date,
): T[] {
  const rank = (status: string) => (status === "in_progress" ? 0 : 1);
  return bookings
    .filter((b) => b.status === "accepted" || b.status === "in_progress")
    .slice()
    .sort((a, b) => {
      const byStatus = rank(a.status) - rank(b.status);
      if (byStatus !== 0) return byStatus;
      const ka = scheduledStartKey(a);
      const kb = scheduledStartKey(b);
      if (ka === kb) return 0;
      if (ka === null) return 1;
      if (kb === null) return -1;
      return ka < kb ? -1 : 1;
    });
}

/**
 * Whether the welper can check in right now: the booking is `accepted` and
 * either the check-in window has opened (`now >= checkInAvailableAt`) or the
 * BFF already lists the "check-in" action (same rule as the web job page).
 */
export function canCheckInNow(booking: CheckInBookingLike, now: Date): boolean {
  if (booking.status !== "accepted") return false;
  if (booking.availableActions?.includes("check-in")) return true;
  if (!booking.checkInAvailableAt) return false;
  const opensAt = Date.parse(booking.checkInAvailableAt);
  return Number.isFinite(opensAt) && now.getTime() >= opensAt;
}
