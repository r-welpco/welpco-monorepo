import {
  API_ERROR_CODES,
  ApiClientError,
  apiErrorCode,
  apiErrorMessage,
  isNetworkError,
  isRateLimited,
} from "@welpco/api-client";

/**
 * What the review step does with a failed `POST /api/bookings`:
 * - `accountGuard`: EMAIL_VERIFICATION_REQUIRED / SIGNUP_COMPLETION_REQUIRED (useAccountGuardHandler).
 * - `paymentMethod`: no default card → reopen the card row.
 * - `promo`: PROMO_* → inline promo error (`dashboard.promo.errors.<code>`).
 * - `address`: no complete home address → reopen the address row.
 * - `slot`: outside the welper's hours or overlapping a booking → back to "When".
 * - `offline` / `rateLimited` / `other`: banner on the review step.
 */
export type CreateBookingFailure =
  | { kind: "accountGuard" }
  | { kind: "paymentMethod" }
  | { kind: "promo"; code: string }
  | { kind: "address" }
  | { kind: "slot"; reason: "unavailable" | "conflict" | "other"; message: string | null }
  | { kind: "offline" }
  | { kind: "rateLimited" }
  | { kind: "other"; message: string | null };

const ADDRESS_MESSAGE = /address/i;
const SLOT_UNAVAILABLE = /not available in the welper'?s schedule/i;
const SLOT_CONFLICT = /scheduling conflict/i;
const SLOT_OTHER = /time slot|scheduled|start time|end time|blackout|availability|in the past/i;

export function classifyCreateBookingError(error: unknown): CreateBookingFailure {
  if (isNetworkError(error)) return { kind: "offline" };
  if (isRateLimited(error)) return { kind: "rateLimited" };

  const code = apiErrorCode(error);
  if (code === API_ERROR_CODES.emailVerificationRequired || code === API_ERROR_CODES.signupCompletionRequired) {
    return { kind: "accountGuard" };
  }
  if (code === API_ERROR_CODES.paymentMethodRequired) return { kind: "paymentMethod" };
  if (code?.startsWith("PROMO_")) return { kind: "promo", code };

  const message = apiErrorMessage(error);
  const status = error instanceof ApiClientError ? error.statusCode : undefined;
  if (status === 400 && !code && message) {
    if (ADDRESS_MESSAGE.test(message)) return { kind: "address" };
    if (SLOT_UNAVAILABLE.test(message)) return { kind: "slot", reason: "unavailable", message };
    if (SLOT_CONFLICT.test(message)) return { kind: "slot", reason: "conflict", message };
    if (SLOT_OTHER.test(message)) return { kind: "slot", reason: "other", message };
  }
  return { kind: "other", message };
}

/** Translation key under `dashboard.promo` for a promo failure code (unknown codes → PROMO_INVALID). */
export function promoErrorKey(code: string | undefined, known: (key: string) => boolean): string {
  const key = code?.startsWith("PROMO_") ? `errors.${code}` : "";
  return key && known(key) ? key : "errors.PROMO_INVALID";
}
