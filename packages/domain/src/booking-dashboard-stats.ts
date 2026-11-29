/**
 * Dashboard counts and stat tiles computed from a booking list. Moved from
 * the web dashboard so web and mobile agree. Bookings are typed structurally
 * (any `@welpco/api-client` BookingItem fits).
 */

/** The booking fields these helpers read. */
export interface DashboardBookingLike {
  status: string;
  scheduledDate?: string | null;
  welperEarningsCents?: number | null;
}

export type DashboardStatItem = {
  title: string;
  value: string | number;
  change?: string;
  trend?: "up" | "down";
};

const ACTIVE_STATUSES = new Set<string>(["pending", "accepted", "in_progress"]);
const COMPLETED_STATUSES = new Set<string>(["completed", "payment_released"]);

/**
 * Bookings that have a future scheduled date and aren't cancelled/declined.
 * Drives the "You have N upcoming bookings" subtitle.
 */
export function countUpcomingBookings(bookings: DashboardBookingLike[]): number {
  const now = Date.now();
  return bookings.filter((b) => {
    if (!b.scheduledDate) return false;
    if (b.status === "cancelled" || b.status === "declined") return false;
    const scheduled = b.scheduledDate.length === 10
      ? new Date(`${b.scheduledDate}T23:59:59`).getTime()
      : new Date(b.scheduledDate).getTime();
    return Number.isFinite(scheduled) && scheduled >= now;
  }).length;
}

/**
 * Welper-side: bookings the welper hasn't accepted yet. These need their action.
 * Surfaced in the "Needs your attention" zone.
 */
export function countPendingForWelper(bookings: DashboardBookingLike[]): number {
  return bookings.filter((b) => b.status === "pending").length;
}

export function computeCustomerStatsFromBookings(
  bookings: DashboardBookingLike[],
  favoriteWelperCount: number,
  labels: {
    activeBookings: string;
    bookingsCompleted: string;
    favoriteWelpers: string;
  },
): DashboardStatItem[] {
  const active = bookings.filter((b) => ACTIVE_STATUSES.has(b.status)).length;
  const completed = bookings.filter((b) => COMPLETED_STATUSES.has(b.status));
  const servicesUsed = completed.length;

  return [
    { title: labels.activeBookings, value: active },
    { title: labels.bookingsCompleted, value: servicesUsed },
    { title: labels.favoriteWelpers, value: favoriteWelperCount },
  ];
}

export function computeWelperStatsFromBookings(
  bookings: DashboardBookingLike[],
  labels: {
    activeJobs: string;
    totalEarnings: string;
    completedJobs: string;
  },
): DashboardStatItem[] {
  const active = bookings.filter((b) => ACTIVE_STATUSES.has(b.status)).length;
  const completed = bookings.filter((b) => COMPLETED_STATUSES.has(b.status));
  const completedCount = completed.length;
  const earningsCents = completed.reduce(
    (sum, b) => sum + (typeof b.welperEarningsCents === "number" ? b.welperEarningsCents : 0),
    0,
  );
  const earningsLabel =
    earningsCents > 0 ? `$${(earningsCents / 100).toFixed(2)}` : "$0.00";

  // Rating tile intentionally omitted: BFF doesn't surface a welper-aggregate
  // rating yet, and a placeholder em-dash reads as "we have nothing for you"
  // (bible §22.6 — no fake/empty social proof). Reintroduce when BFF exposes it.
  return [
    { title: labels.activeJobs, value: active },
    { title: labels.totalEarnings, value: earningsLabel },
    { title: labels.completedJobs, value: completedCount },
  ];
}
