/** Booking statuses returned by the BFF (same union as `@welpco/api-client` BookingStatus). */
export const BOOKING_STATUSES = [
  "pending",
  "accepted",
  "in_progress",
  "completed",
  "payment_released",
  "declined",
  "cancelled",
  "disputed",
  "no_show",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type BookingStatusTone = "neutral" | "info" | "success" | "warning" | "danger";

/** Statuses shown under "Upcoming" in the customer app (service still ahead or under way). */
export const UPCOMING_BOOKING_STATUSES: readonly BookingStatus[] = ["pending", "accepted", "in_progress"];

/** Statuses shown under "Past" in the customer app. */
export const PAST_BOOKING_STATUSES: readonly BookingStatus[] = [
  "completed",
  "payment_released",
  "declined",
  "cancelled",
  "disputed",
  "no_show",
];

const UPCOMING = new Set<string>(UPCOMING_BOOKING_STATUSES);
const PAST = new Set<string>(PAST_BOOKING_STATUSES);

export function isBookingStatus(value: string): value is BookingStatus {
  return (BOOKING_STATUSES as readonly string[]).includes(value);
}

export function isUpcomingBooking(booking: { status: string }): boolean {
  return UPCOMING.has(booking.status);
}

export function isPastBooking(booking: { status: string }): boolean {
  return PAST.has(booking.status);
}

/** Badge tone per status; mirrors the web STATUS_COLOR_MAP (amber/blue/green/gray/red/orange). */
const STATUS_TONES: Record<BookingStatus, BookingStatusTone> = {
  pending: "warning",
  accepted: "info",
  in_progress: "success",
  completed: "neutral",
  payment_released: "success",
  declined: "danger",
  cancelled: "danger",
  disputed: "warning",
  no_show: "danger",
};

export function bookingStatusTone(status: string): BookingStatusTone {
  return isBookingStatus(status) ? STATUS_TONES[status] : "neutral";
}

/** Structural subset of a booking the customer action check reads. */
export interface CustomerActionBooking {
  status: string;
  paymentPhase?: string | null;
  paymentAuthorizationStatus?: string | null;
}

const ACTIONABLE_AUTHORIZATION = new Set(["failed", "requires_action"]);

/**
 * True when the customer has to do something about the payment: the payment
 * needs 3-D Secure / confirmation, or the card hold for an accepted booking
 * failed or needs action.
 */
export function customerNeedsAction(booking: CustomerActionBooking): boolean {
  if (booking.paymentPhase === "requires_action") return true;
  if (booking.status !== "accepted") return false;
  return (
    ACTIONABLE_AUTHORIZATION.has(booking.paymentAuthorizationStatus ?? "") ||
    booking.paymentPhase === "failed"
  );
}

/** Reviews open once the service is completed (payment captured or released). */
export function canReviewBooking(status: string): boolean {
  return status === "completed" || status === "payment_released";
}

/** The BFF lists "cancel" in `availableActions` when the caller may cancel. */
export function canCancelBooking(availableActions: readonly string[] | null | undefined): boolean {
  return !!availableActions?.includes("cancel");
}

/**
 * One plain-language vocabulary for booking statuses across the redesigned
 * screens. Several backend statuses share one wording on purpose.
 */
const STATUS_KEY = {
  accepted: "confirmed",
  in_progress: "inProgress",
  completed: "completed",
  payment_released: "completed",
  disputed: "problem",
  no_show: "noShow",
  cancelled: "cancelled",
  declined: "declined",
} as const satisfies Record<Exclude<BookingStatus, "pending">, string>;

export function bookingStatusKey(status: string, isWelper = false) {
  if (!isBookingStatus(status)) return "unknown";
  if (status === "pending") return isWelper ? "pendingWelper" : "pendingCustomer";
  return STATUS_KEY[status];
}
