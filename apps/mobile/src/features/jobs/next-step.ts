/**
 * What a job's status means for the Welper: the status hero's "what's next"
 * key and tone. Pure and tested; screens map keys to `mobile.jobs.nextStep.*`.
 */
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { requestStarted, type BookingStatusTone } from "@welpco/domain";
import { checkInWindow } from "./check-in";

export type JobStepKey =
  | "respond"
  | "tooLate"
  | "holdIssue"
  | "checkInOpen"
  | "checkInLater"
  | "unscheduled"
  | "inProgress"
  | "awaitingCustomerApproval"
  | "completed"
  | "paid"
  | "cancelledByCustomer"
  | "cancelledByYou"
  | "cancelledDeadline"
  | "cancelled"
  | "declined"
  | "disputed"
  | "noShow";

export interface JobStep {
  key: JobStepKey;
  tone: BookingStatusTone;
}

type StepBooking = Pick<
  BookingItem,
  | "status"
  | "paymentPhase"
  | "cancellationSource"
  | "availableActions"
  | "checkInAvailableAt"
  | "scheduledDate"
  | "scheduledStartTime"
  | "scheduledEndTime"
  | "timezoneName"
>;

/** Card-hold phases on an accepted job that the customer has to fix. */
const HOLD_ISSUE_PHASES = new Set<string>(["requires_action", "failed", "canceled"]);

export function welperNextStep(booking: StepBooking, now: number = Date.now()): JobStep {
  const step = (key: JobStepKey, tone: BookingStatusTone): JobStep => ({ key, tone });
  switch (booking.status) {
    case "pending":
      return step(requestStarted(booking, now) ? "tooLate" : "respond", "warning");
    case "accepted": {
      if (HOLD_ISSUE_PHASES.has(booking.paymentPhase ?? "none")) return step("holdIssue", "warning");
      const window = checkInWindow(booking, now);
      if (window?.state === "open") return step("checkInOpen", "success");
      if (window?.state === "unavailable") return step("unscheduled", "warning");
      return step("checkInLater", "info");
    }
    case "in_progress":
      return step("inProgress", "success");
    case "completed":
      return booking.paymentPhase === "requires_action"
        ? step("awaitingCustomerApproval", "warning")
        : step("completed", "neutral");
    case "payment_released":
      return step("paid", "success");
    case "cancelled":
      switch (booking.cancellationSource) {
        case "customer":
          return step("cancelledByCustomer", "danger");
        case "welper":
          return step("cancelledByYou", "danger");
        case "payment_authorization_deadline":
          return step("cancelledDeadline", "danger");
        default:
          return step("cancelled", "danger");
      }
    case "declined":
      return step("declined", "danger");
    case "disputed":
      return step("disputed", "warning");
    case "no_show":
      return step("noShow", "danger");
    default:
      return step("completed", "neutral");
  }
}

/** Detail polls every 30 s while something can still change without the Welper (D7). */
export function shouldPollJob(booking: Pick<BookingItem, "status"> | undefined): boolean {
  return !!booking && (booking.status === "pending" || booking.status === "accepted" || booking.status === "in_progress");
}
