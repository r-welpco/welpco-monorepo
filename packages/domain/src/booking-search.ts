import { MIN_BOOKING_DURATION_MINUTES, MAX_BOOKING_DURATION_MINUTES } from "./booking-pricing";
import { parseDateOnly, todayLocalIso } from "./date-only";

/** Only customer-supplied search hints. No address, coordinates or reservation. */
export type BookingSearch = {
  date?: string;
  startTime?: string;
  endTime?: string;
  postalCode?: string;
};

export function searchPostalCode(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const code = value.replace(/\s/g, "").toUpperCase();
  if (/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(code)) return code.slice(0, 3) + " " + code.slice(3);
}

/** Keep a valid day even if the window is incomplete or outside booking limits. */
export function bookingSearch(input: Partial<Record<keyof BookingSearch, unknown>>, now = new Date()): BookingSearch {
  const { date, startTime, endTime } = input;
  const postalCode = searchPostalCode(input.postalCode);
  const result: BookingSearch = postalCode ? { postalCode } : {};
  const today = todayLocalIso(now);
  if (typeof date !== "string" || !parseDateOnly(date) || date < today) return result;
  result.date = date;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (typeof startTime !== "string" || typeof endTime !== "string" || !clock.test(startTime) || !clock.test(endTime)) return result;
  const length = minutes(endTime) - minutes(startTime);
  if (length < MIN_BOOKING_DURATION_MINUTES || length > MAX_BOOKING_DURATION_MINUTES || (date === today && minutes(startTime) <= now.getHours() * 60 + now.getMinutes())) return result;
  return { ...result, startTime, endTime };
}
