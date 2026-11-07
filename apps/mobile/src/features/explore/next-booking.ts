import { isUpcomingBooking, todayLocalIso } from "@welpco/domain";

interface UpcomingCandidate {
  status: string;
  scheduledDate: string | null;
  scheduledStartTime: string | null;
}

function sortKey(booking: UpcomingCandidate): string {
  // In-progress jobs come first; then by date and start time.
  if (booking.status === "in_progress") return "0";
  return `1${booking.scheduledDate ?? "9999-12-31"}T${booking.scheduledStartTime ?? "00:00"}`;
}

/**
 * The customer's next booking: one under way, else the earliest pending or
 * accepted booking from today on. Pending/accepted bookings whose date has
 * passed are stale and skipped.
 */
export function pickNextUpcomingBooking<T extends UpcomingCandidate>(
  bookings: readonly T[],
  now: Date = new Date(),
): T | null {
  const today = todayLocalIso(now);
  const candidates = bookings.filter(
    (b) =>
      isUpcomingBooking(b) &&
      (b.status === "in_progress" || !b.scheduledDate || b.scheduledDate >= today),
  );
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => sortKey(a).localeCompare(sortKey(b)))[0] ?? null;
}
