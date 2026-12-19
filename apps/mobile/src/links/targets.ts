/**
 * Link targets travel to the `/open` screen as a route param
 * (docs/mobile-phase-4-plan.md, P-D6).
 */
import * as SecureStore from "expo-secure-store";
import { bookingSearch, parseAppLink, profileSource, type AppLinkTarget } from "@welpco/domain";

export function encodeTarget(target: AppLinkTarget): string {
  return JSON.stringify(target);
}

const KINDS = new Set<AppLinkTarget["kind"]>([
  "booking",
  "chat",
  "inbox",
  "welperHandle",
  "welper",
  "book",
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
        if (value.kind === "welper") return /^[A-Za-z0-9-]{1,64}$/.test(value.welperId)
          ? { kind: "welper", welperId: value.welperId, ...profileSource(value.src) } : null;
        if (value.kind === "book") {
          const isId = (id: unknown) => typeof id === "string" && /^[A-Za-z0-9-]{1,64}$/.test(id);
          return isId(value.welperId) && isId(value.offeringId)
            ? { kind: "book", welperId: value.welperId, offeringId: value.offeringId, ...(isId(value.typeId) ? { typeId: value.typeId } : {}), ...(value.search ? { search: bookingSearch(value.search) } : {}) }
            : null;
        }
        if (value.kind === "welperHandle") return /^[A-Za-z0-9._-]{1,64}$/.test(value.handle)
          ? { kind: "welperHandle", handle: value.handle, ...profileSource(value.src) } : null;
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

/**
 * A booking a guest started is kept on the device, so it survives the app
 * closing during sign-up. Other pending links live in memory only.
 */
const STORED_KEY = "welpco.pendingBooking";
export const PENDING_BOOKING_TTL_MS = 24 * 60 * 60 * 1000;

/** `undefined` until the stored booking has been read. */
let pending: AppLinkTarget | null | undefined;
let stored = false;

function readStored(now: number): AppLinkTarget | null {
  try {
    const raw = SecureStore.getItem(STORED_KEY);
    if (!raw) return null;
    stored = true;
    const saved = JSON.parse(raw) as { target?: unknown; savedAt?: unknown };
    const target = decodeTarget({ target: JSON.stringify(saved.target) });
    const fresh = typeof saved.savedAt === "number" && now - saved.savedAt >= 0 && now - saved.savedAt < PENDING_BOOKING_TTL_MS;
    if (target?.kind === "book" && fresh) return target;
    clearStored();
    return null;
  } catch {
    return null;
  }
}

function clearStored(): void {
  if (!stored) return;
  stored = false;
  SecureStore.deleteItemAsync(STORED_KEY).catch(() => undefined);
}

/** A link that arrived before sign-in; opened once the user is in the app. */
export function setPendingLink(target: AppLinkTarget | null, now: number = Date.now()): void {
  // Find out whether an older booking is stored, so replacing or clearing removes it.
  if (pending === undefined) readStored(now);
  pending = target && target.kind !== "home" ? target : null;
  if (pending?.kind === "book") {
    stored = true;
    SecureStore.setItemAsync(STORED_KEY, JSON.stringify({ target: pending, savedAt: now })).catch(() => undefined);
  } else {
    clearStored();
  }
}

/** Read without clearing (safe during render); `/open` clears it once it takes over. */
export function peekPendingLink(now: number = Date.now()): AppLinkTarget | null {
  if (pending === undefined) pending = readStored(now);
  return pending;
}

/** Tests only: forget the in-memory state so the next read goes to storage. */
export function resetPendingLinkForTests(): void {
  pending = undefined;
  stored = false;
}

/** Links a signed-out visitor can open: a welper's public profile. */
export function isGuestLink(target: AppLinkTarget): target is Extract<AppLinkTarget, { kind: "welper" | "welperHandle" }> {
  return target.kind === "welper" || target.kind === "welperHandle";
}
