/**
 * BFF errors on Welper job actions → stable kinds the screens turn into copy.
 * Offline, rate limits and the email-verification gate are handled first by
 * `@/lib/errors`; these cover what's specific to jobs. Pure and tested.
 */
import { ApiClientError, apiErrorCode, apiErrorMessage } from "@welpco/api-client";
import type { FinishError } from "./finish-form";

export const JOB_ERROR_CODES = {
  payoutAccountRequired: "PAYOUT_ACCOUNT_REQUIRED",
  paymentMethodRequired: "PAYMENT_METHOD_REQUIRED",
  paymentRequiresAction: "payment_requires_action",
  checkInTooEarly: "CHECK_IN_TOO_EARLY",
  scheduleUnavailable: "BOOKING_SCHEDULE_UNAVAILABLE",
} as const;

function statusOf(error: unknown): number | undefined {
  return error instanceof ApiClientError ? error.statusCode : undefined;
}

function messageOf(error: unknown): string {
  return (apiErrorMessage(error) ?? (error instanceof ApiClientError ? error.message : "")).toLowerCase();
}

export type AcceptErrorKind =
  /** No payout account yet: send the Welper to payout setup. */
  | "payout"
  /** The customer's card couldn't be held; the request stays pending. */
  | "customerCard"
  /** The Welper already has a job at that time. */
  | "conflict"
  /** Cancelled or answered meanwhile. */
  | "gone"
  | "generic";

export function classifyAcceptError(error: unknown): AcceptErrorKind {
  const code = apiErrorCode(error);
  if (code === JOB_ERROR_CODES.payoutAccountRequired) return "payout";
  if (code === JOB_ERROR_CODES.paymentMethodRequired || code === JOB_ERROR_CODES.paymentRequiresAction) {
    return "customerCard";
  }
  const status = statusOf(error);
  if (status === 404) return "gone";
  if (status === 402) return "customerCard";
  if (status !== 400 && status !== 409) return "generic";
  const message = messageOf(error);
  if (message.includes("conflict")) return "conflict";
  if (message.includes("no longer pending") || message.includes("invalid status transition") || message.includes("cannot transition")) {
    return "gone";
  }
  // Stripe's own messages ("Your card was declined.") and the BFF's hold failures.
  if (/card|payment|authori[sz]/.test(message)) return "customerCard";
  return "generic";
}

export type CheckInErrorKind = "tooEarly" | "noSchedule" | "generic";

export function classifyCheckInError(error: unknown): CheckInErrorKind {
  const code = apiErrorCode(error);
  if (code === JOB_ERROR_CODES.checkInTooEarly) return "tooEarly";
  if (code === JOB_ERROR_CODES.scheduleUnavailable) return "noSchedule";
  return "generic";
}

export type ReceiptErrorKind = FinishError | "notInProgress" | "generic";

/** The BFF's receipt validation messages (English, no codes) → the form's own error keys. */
const RECEIPT_MESSAGES: ReadonlyArray<[RegExp, ReceiptErrorKind]> = [
  [/must be after check-in/, "endBeforeStart"],
  [/at least \d+ hour/, "minDuration"],
  [/cannot exceed/, "maxDuration"],
  [/in the future/, "checkOutFuture"],
  [/too far before the scheduled start/, "checkInTooEarly"],
  [/too far after the scheduled end/, "checkOutTooLate"],
  [/while the booking is in progress|only be prepared while/, "notInProgress"],
];

export function classifyReceiptError(error: unknown): ReceiptErrorKind {
  if (statusOf(error) !== 400) return "generic";
  const message = messageOf(error);
  return RECEIPT_MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? "generic";
}
