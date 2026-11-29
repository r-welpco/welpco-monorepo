/**
 * Link targets travel to the `/open` screen as a route param
 * (docs/mobile-phase-4-plan.md, P-D6).
 */
import { parseAppLink, type AppLinkTarget } from "@welpco/domain";

export function encodeTarget(target: AppLinkTarget): string {
  return JSON.stringify(target);
}

const KINDS = new Set<AppLinkTarget["kind"]>([
  "booking",
  "chat",
  "inbox",
  "welperHandle",
  "welper",
  "payout",
  "notificationSettings",
  "verifyEmail",
  "home",
]);

/** Accepts `target` (encoded) or `to` (a web path or URL). Anything malformed is null. */
export function decodeTarget(params: { target?: string | string[]; to?: string | string[] }): AppLinkTarget | null {
  const raw = Array.isArray(params.target) ? params.target[0] : params.target;
  if (raw) {
    try {
      const value = JSON.parse(raw) as AppLinkTarget;
      if (value && typeof value === "object" && KINDS.has(value.kind)) {
        // Re-validate ids through the parser's rules by round-tripping known shapes.
        if (value.kind === "booking" || value.kind === "chat") {
          return /^[A-Za-z0-9-]{1,64}$/.test(value.bookingId) ? value : null;
        }
        if (value.kind === "welper") return /^[A-Za-z0-9-]{1,64}$/.test(value.welperId) ? value : null;
        if (value.kind === "welperHandle") return /^[A-Za-z0-9._-]{1,64}$/.test(value.handle) ? value : null;
        return value;
      }
    } catch {
      return null;
    }
    return null;
  }
  const to = Array.isArray(params.to) ? params.to[0] : params.to;
  return to ? parseAppLink(to) : null;
}

let pending: AppLinkTarget | null = null;

/** A link that arrived before sign-in; opened once the user is in the app. */
export function setPendingLink(target: AppLinkTarget | null): void {
  pending = target && target.kind !== "home" ? target : null;
}

/** Read without clearing (safe during render); `/open` clears it once it takes over. */
export function peekPendingLink(): AppLinkTarget | null {
  return pending;
}

/** Links a signed-out visitor can open: a welper's public profile. */
export function isGuestLink(target: AppLinkTarget): target is Extract<AppLinkTarget, { kind: "welper" | "welperHandle" }> {
  return target.kind === "welper" || target.kind === "welperHandle";
}
