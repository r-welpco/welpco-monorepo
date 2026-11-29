import type { BookingItem } from "@welpco/api-client/services/booking-service";

export type TimelineKey =
  | "created"
  | "accepted"
  | "checkedIn"
  | "checkedOut"
  | "receiptSent"
  | "completed"
  | "cancelled"
  | "declined";

export interface TimelineEvent {
  key: TimelineKey;
  at: string;
  /** Cancelled or declined: drawn in the danger color. */
  terminal: boolean;
}

type TimelineBooking = Pick<
  BookingItem,
  "createdAt" | "acceptedAt" | "checkedInAt" | "checkedOutAt" | "completedAt" | "cancelledAt" | "declinedAt" | "serviceReceipt"
>;

/** Booking history in time order (same events as the web timeline). */
export function buildTimeline(booking: TimelineBooking): TimelineEvent[] {
  const receiptAt = booking.serviceReceipt
    ? (booking.serviceReceipt.sentToCustomerAt ?? booking.serviceReceipt.confirmedAt)
    : null;
  const candidates: Array<[TimelineKey, string | null | undefined]> = [
    ["created", booking.createdAt],
    ["accepted", booking.acceptedAt],
    ["checkedIn", booking.checkedInAt],
    ["checkedOut", booking.checkedOutAt],
    ["receiptSent", receiptAt],
    ["completed", booking.completedAt],
    ["cancelled", booking.cancelledAt],
    ["declined", booking.declinedAt],
  ];
  return candidates
    .filter((entry): entry is [TimelineKey, string] => !!entry[1] && !Number.isNaN(new Date(entry[1]).getTime()))
    .map(([key, at], index) => ({ key, at, terminal: key === "cancelled" || key === "declined", index }))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || a.index - b.index)
    .map(({ key, at, terminal }) => ({ key, at, terminal }));
}
