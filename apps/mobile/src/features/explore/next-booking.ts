import { upcomingAppointments, type BookingWindow } from "@welpco/domain";

/** Keep live work first and leave elapsed but unresolved requests in Bookings. */
export function pickNextUpcomingBooking<T extends BookingWindow>(
  bookings: readonly T[],
  now: Date = new Date(),
): T | null {
  return upcomingAppointments(bookings, now.getTime())[0] ?? null;
}
