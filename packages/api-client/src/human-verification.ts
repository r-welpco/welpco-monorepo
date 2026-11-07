/**
 * Human verification (Cloudflare Turnstile) contract shared by web and mobile.
 *
 * The BFF checks the token's `action` against the endpoint
 * (`HumanVerificationService.assertVerified`), so each form requests a token
 * for its own action. The honeypot field must be sent empty.
 */

/** Actions the BFF expects, per endpoint. */
export const HUMAN_CHECK_ACTIONS = {
  /** `POST /api/auth/signup/begin` */
  signupBegin: "signup_begin",
  /** `POST /api/auth/reset-password` */
  passwordReset: "password_reset",
  /** `POST /api/auth/resend-verification-email` */
  resendVerification: "resend_verification",
} as const;

export type HumanCheckAction = (typeof HUMAN_CHECK_ACTIONS)[keyof typeof HUMAN_CHECK_ACTIONS];

export function isHumanCheckAction(value: unknown): value is HumanCheckAction {
  return Object.values(HUMAN_CHECK_ACTIONS).includes(value as HumanCheckAction);
}

/** Body field names the BFF reads. */
export const TURNSTILE_TOKEN_FIELD = "turnstileToken";
export const HONEYPOT_FIELD = "website";

/**
 * Web page the mobile app loads in a WebView to obtain a token:
 * `${WEB_URL}${TURNSTILE_EMBED_PATH}?action=<HumanCheckAction>`.
 */
export const TURNSTILE_EMBED_PATH = "/embed/turnstile";

/** Messages the embed page posts through `window.ReactNativeWebView.postMessage` (JSON). */
export type TurnstileEmbedMessage =
  | { source: "welpco-turnstile"; type: "token"; action: HumanCheckAction; token: string }
  | { source: "welpco-turnstile"; type: "expired"; action: HumanCheckAction }
  | { source: "welpco-turnstile"; type: "error"; action: HumanCheckAction }
  /** No site key configured (local dev): the BFF accepts requests without a token outside production. */
  | { source: "welpco-turnstile"; type: "unavailable"; action: HumanCheckAction };

export function parseTurnstileEmbedMessage(raw: string): TurnstileEmbedMessage | null {
  try {
    const data = JSON.parse(raw) as Partial<TurnstileEmbedMessage>;
    if (data?.source !== "welpco-turnstile" || !isHumanCheckAction(data.action)) return null;
    if (data.type === "token") {
      return typeof (data as { token?: unknown }).token === "string"
        ? (data as TurnstileEmbedMessage)
        : null;
    }
    return data.type === "expired" || data.type === "error" || data.type === "unavailable"
      ? (data as TurnstileEmbedMessage)
      : null;
  } catch {
    return null;
  }
}
