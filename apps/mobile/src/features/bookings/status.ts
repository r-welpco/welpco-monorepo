/**
 * What a booking's status means for the customer: the one-line "what happens
 * next", the card-hold line, the primary action, and whether to poll.
 * Ported from the web booking detail (customer branches); pure and tested.
 * Screens map the returned keys to `mobile.bookings.*` copy.
 */
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { bookingStatusTone, canReviewBooking, type BookingStatusTone } from "@welpco/domain";

export type PaymentPhase = NonNullable<BookingItem["paymentPhase"]>;

type StatusBooking = Pick<
  BookingItem,
  | "status"
  | "totalPrice"
  | "paymentPhase"
  | "paymentClientSecret"
  | "paymentAuthorizationFailureCode"
  | "paymentAuthorizationDueAt"
  | "paymentAuthorizationDeadlineAt"
  | "captureEligibleAt"
  | "cancellationSource"
  | "cancellationFeeCents"
  | "checkedInAt"
>;

/** Phases where an accepted booking's hold isn't in place and the customer can approve it. */
const HOLD_APPROVAL_PHASES = new Set<string>(["requires_action", "failed", "pending", "canceled"]);
/** Phases where the hold is still being set up, so detail polls for the outcome. */
const HOLD_SETUP_PHASES = new Set<string>(["none", "scheduled", "pending", "requires_action"]);

/** The accepted booking's card hold needs the customer (authenticate, retry or re-approve). */
export function needsHoldApproval(booking: StatusBooking): boolean {
  return (
    booking.status === "accepted" &&
    (booking.totalPrice ?? 0) > 0 &&
    HOLD_APPROVAL_PHASES.has(booking.paymentPhase ?? "none")
  );
}

/** After the receipt, the total exceeded the hold and the bank wants the customer to approve the rest. */
export function needsExtraChargeApproval(booking: StatusBooking): boolean {
  return (
    booking.status !== "accepted" &&
    booking.paymentPhase === "requires_action" &&
    !!booking.paymentClientSecret
  );
}

/** Booking detail polls every 30 s while the welper hasn't answered or the hold isn't placed yet (D7). */
export function shouldPollBooking(booking: Pick<BookingItem, "status" | "paymentPhase"> | undefined): boolean {
  if (!booking) return false;
  if (booking.status === "pending") return true;
  return booking.status === "accepted" && HOLD_SETUP_PHASES.has(booking.paymentPhase ?? "none");
}

export type PrimaryAction = "approveHold" | "approveExtraCharge" | "review" | null;

/** The one thing the bottom bar offers, most urgent first. `hasReview` is undefined while the review loads. */
export function primaryAction(booking: StatusBooking, hasReview: boolean | undefined): PrimaryAction {
  if (needsHoldApproval(booking)) return "approveHold";
  if (needsExtraChargeApproval(booking)) return "approveExtraCharge";
  if (canReviewBooking(booking.status) && hasReview === false) return "review";
  return null;
}

export type NextStepKey =
  | "pending"
  | "holdPlacing"
  | "holdScheduled"
  | "holdNeedsAction"
  | "holdFailed"
  | "holdCanceled"
  | "holdExpired"
  | "holdPending"
  | "confirmed"
  | "inProgress"
  | "extraCharge"
  | "completedAwaitingCapture"
  | "completed"
  | "paymentReleased"
  | "cancelledDeadline"
  | "cancelledWithFee"
  | "cancelledByWelper"
  | "cancelled"
  | "declined"
  | "disputed"
  | "noShow";

export type NextStepTone = BookingStatusTone;

export interface NextStep {
  key: NextStepKey;
  tone: NextStepTone;
  /** True when the customer has to act (drives the warning styling). */
  actionNeeded: boolean;
  /** Extra copy for the hold: "approve before {date}" when the BFF set a deadline. */
  deadlineAt?: string | null;
}

/** "What happens next" for the status hero. */
export function nextStep(booking: StatusBooking): NextStep {
  const phase = booking.paymentPhase ?? "none";
  const step = (key: NextStepKey, tone: NextStepTone, actionNeeded = false): NextStep => ({ key, tone, actionNeeded });

  switch (booking.status) {
    case "pending":
      return step("pending", "warning");
    case "accepted": {
      if (needsHoldApproval(booking)) {
        const key: NextStepKey =
          phase === "requires_action"
            ? "holdNeedsAction"
            : phase === "failed"
              ? "holdFailed"
              : phase === "canceled"
                ? booking.paymentAuthorizationFailureCode === "authorization_expired"
                  ? "holdExpired"
                  : "holdCanceled"
                : "holdPending";
        return { ...step(key, phase === "failed" ? "danger" : "warning", true), deadlineAt: booking.paymentAuthorizationDeadlineAt ?? null };
      }
      if (phase === "scheduled") return step("holdScheduled", "info");
      if (phase === "authorized" || phase === "captured" || (booking.totalPrice ?? 0) <= 0) return step("confirmed", "success");
      return step("holdPlacing", "info");
    }
    case "in_progress":
      return step("inProgress", "success");
    case "completed":
      if (needsExtraChargeApproval(booking)) return step("extraCharge", "warning", true);
      if (phase === "authorized") return step("completedAwaitingCapture", "neutral");
      return step("completed", "neutral");
    case "payment_released":
      return step("paymentReleased", "success");
    case "cancelled":
      if (booking.cancellationSource === "payment_authorization_deadline") return step("cancelledDeadline", "danger");
      if ((booking.cancellationFeeCents ?? 0) > 0) return step("cancelledWithFee", "danger");
      if (booking.cancellationSource === "welper") return step("cancelledByWelper", "danger");
      return step("cancelled", "danger");
    case "declined":
      return step("declined", "danger");
    case "disputed":
      return step("disputed", "warning");
    case "no_show":
      return step("noShow", "danger");
    default:
      return step("completed", bookingStatusTone(booking.status));
  }
}

export type HoldLineKey =
  | "scheduled"
  | "scheduledNoDate"
  | "placing"
  | "needsApproval"
  | "authorized"
  | "authorizedUntil"
  | "captured"
  | "failed"
  | "extraCharge";

export interface HoldLine {
  key: HoldLineKey;
  /** ISO instant to show in the line ({date}). */
  at?: string | null;
}

/** The payment line under the price, by payment phase; null when there's nothing to say. */
export function holdLine(booking: StatusBooking): HoldLine | null {
  const phase = booking.paymentPhase ?? "none";
  if ((booking.totalPrice ?? 0) <= 0 && phase === "none") return null;
  if (booking.status === "declined" || booking.status === "pending") return null;
  if (booking.status === "cancelled") {
    return (booking.cancellationFeeCents ?? 0) > 0 ? { key: "captured" } : null;
  }
  if (needsHoldApproval(booking)) return { key: "needsApproval" };
  if (needsExtraChargeApproval(booking)) return { key: "extraCharge" };
  switch (phase) {
    case "scheduled":
      return booking.paymentAuthorizationDueAt
        ? { key: "scheduled", at: booking.paymentAuthorizationDueAt }
        : { key: "scheduledNoDate" };
    case "none":
    case "pending":
      return booking.status === "accepted" ? { key: "placing" } : null;
    case "authorized":
      return booking.captureEligibleAt ? { key: "authorizedUntil", at: booking.captureEligibleAt } : { key: "authorized" };
    case "captured":
      return { key: "captured" };
    case "failed":
    case "canceled":
      return { key: "failed" };
    default:
      return null;
  }
}
