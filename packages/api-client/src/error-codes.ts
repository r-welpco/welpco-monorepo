import { ApiClientError } from "./client";

/** Structured `code` values the BFF returns on auth and signup endpoints. */
export const API_ERROR_CODES = {
  /** 409 — signup/begin for an email that already has an account it can't resume (completed, or wrong password / locked / inactive). */
  accountExists: "ACCOUNT_EXISTS",
  /** 409 — select-role after the identity step is done. */
  roleLocked: "ROLE_LOCKED",
  /** 400 — identity step with an under-18 welper date of birth. */
  minorSignupUnavailable: "MINOR_SIGNUP_UNAVAILABLE",
  /** 422 — finish with required steps missing; body has `missingFields` and `nextStep`. */
  incompleteSignup: "INCOMPLETE_SIGNUP",
  /** 403 — product endpoints until signup is finished. */
  signupCompletionRequired: "SIGNUP_COMPLETION_REQUIRED",
  /** 403 — bookable actions until the email is verified. */
  emailVerificationRequired: "EMAIL_VERIFICATION_REQUIRED",
  /** 400 — public text (bio, offerings…) with contact details or negotiation; body has `violations`, `fields`. */
  marketplacePolicyViolation: "MARKETPLACE_DESCRIPTION_POLICY_VIOLATION",
  /** 400 — booking create without a default card. */
  paymentMethodRequired: "PAYMENT_METHOD_REQUIRED",
  /** 400 — promo code changed between preview and booking; re-validate. */
  promoChanged: "PROMO_CHANGED",
  /** Client-side: no access token stored. */
  noToken: "NO_TOKEN",
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

function bodyRecord(error: ApiClientError): Record<string, unknown> | null {
  return typeof error.body === "object" && error.body !== null
    ? (error.body as Record<string, unknown>)
    : null;
}

/** The BFF `code` of an API error (from the error or its body), if any. */
export function apiErrorCode(error: unknown): string | undefined {
  if (!(error instanceof ApiClientError)) return undefined;
  const fromBody = bodyRecord(error)?.code;
  return typeof fromBody === "string" ? fromBody : error.code;
}

/** True when the request never reached the BFF (offline, DNS, timeout). */
export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiClientError && error.statusCode === 0;
}

export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiClientError && error.statusCode === 429;
}

/** `nextStep` from a 422 INCOMPLETE_SIGNUP body. */
export function incompleteSignupNextStep(error: unknown): string | null {
  if (!(error instanceof ApiClientError) || apiErrorCode(error) !== API_ERROR_CODES.incompleteSignup) {
    return null;
  }
  const next = bodyRecord(error)?.nextStep;
  return typeof next === "string" ? next : null;
}

export type MarketplaceViolation = "email" | "phone" | "negotiation";

/** Violations from a MARKETPLACE_DESCRIPTION_POLICY_VIOLATION body; null for other errors. */
export function marketplacePolicyViolations(error: unknown): MarketplaceViolation[] | null {
  if (!(error instanceof ApiClientError) || apiErrorCode(error) !== API_ERROR_CODES.marketplacePolicyViolation) {
    return null;
  }
  const raw = bodyRecord(error)?.violations;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw)].filter(
    (v): v is MarketplaceViolation => v === "email" || v === "phone" || v === "negotiation",
  );
}

/**
 * The BFF's human-readable `message` (validation errors arrive as a string
 * array; the first entry is returned). Null for network errors or when the
 * body has no message.
 */
export function apiErrorMessage(error: unknown): string | null {
  if (!(error instanceof ApiClientError)) return null;
  const message = bodyRecord(error)?.message;
  if (typeof message === "string" && message.trim()) return message;
  if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  return null;
}
