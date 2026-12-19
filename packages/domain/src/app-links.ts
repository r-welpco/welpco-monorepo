/**
 * Which app screen a web link or a push notification points at
 * (docs/mobile-phase-4-plan.md, P-D6). Pure: no URL global needed, so it
 * runs the same on Hermes, Node and the web.
 *
 * Keep the list of paths in sync with `apps/web/lib/app-links.ts`, which
 * publishes them in the association files.
 */
import type { BookingSearch } from "./booking-search";

// Only carry known channel names across navigation, never arbitrary query data.
export function profileSource(value: unknown): { src?: string } {
  return typeof value === "string" && /^(link|qr|story|square|og|qr-story|qr-square|qr-landscape|direct|unknown)$/.test(value)
    ? { src: value }
    : {};
}

export type AppLinkTarget =
  | { kind: "booking"; bookingId: string; view?: "receipt" }
  | { kind: "chat"; bookingId: string }
  | { kind: "inbox" }
  | { kind: "welperHandle"; handle: string; src?: string }
  | { kind: "welper"; welperId: string; src?: string }
  /** Start booking a welper's service. In-app only (a guest who signs up to book); no web path maps to it. */
  | { kind: "book"; welperId: string; offeringId: string; typeId?: string; search?: BookingSearch }
  | { kind: "payout" }
  | { kind: "notificationSettings" }
  | { kind: "verifyEmail" }
  | { kind: "home" };

const ID = /^[A-Za-z0-9-]{1,64}$/;
const HANDLE = /^[A-Za-z0-9._-]{1,64}$/;
const LOCALE_SEGMENTS = new Set(["en", "fr"]);

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

function splitLink(input: string): { segments: string[]; query: Record<string, string> } {
  let rest = input.trim();
  const hash = rest.indexOf("#");
  if (hash !== -1) rest = rest.slice(0, hash);
  // Drop the scheme and host: "https://welpco.com/x", "welpco://x", "exp://host/--/x".
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(rest);
  if (scheme) {
    rest = rest.slice(scheme[0].length);
    const expoPath = rest.indexOf("/--/");
    if (expoPath !== -1) rest = rest.slice(expoPath + 3);
    else if (/^(https?):/i.test(scheme[0])) {
      const slash = rest.indexOf("/");
      rest = slash === -1 ? "" : rest.slice(slash);
    }
  }
  const q = rest.indexOf("?");
  const path = q === -1 ? rest : rest.slice(0, q);
  const query: Record<string, string> = {};
  if (q !== -1) {
    for (const pair of rest.slice(q + 1).split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const key = safeDecode(eq === -1 ? pair : pair.slice(0, eq));
      if (!(key in query)) query[key] = eq === -1 ? "" : safeDecode(pair.slice(eq + 1));
    }
  }
  const segments = path.split("/").filter(Boolean).map(safeDecode);
  if (segments.length > 0 && LOCALE_SEGMENTS.has(segments[0]!)) segments.shift();
  return { segments, query };
}

/** Target for a web URL or path, or null when the app doesn't handle it. */
export function parseAppLink(input: string | null | undefined): AppLinkTarget | null {
  if (!input) return null;
  const { segments: s, query } = splitLink(input);
  const [a, b, c, d] = s;

  if (a === "dashboard") {
    if (s.length === 1) return { kind: "home" };
    if (b === "bookings" && c && ID.test(c)) {
      if (s.length === 3) return { kind: "booking", bookingId: c };
      if (s.length === 4 && d === "receipt") return { kind: "booking", bookingId: c, view: "receipt" };
      return null;
    }
    if (b === "messages") {
      if (s.length === 2) return { kind: "inbox" };
      if (s.length === 3 && c && ID.test(c)) return { kind: "chat", bookingId: c };
      return null;
    }
    if (b === "profile" && s.length === 2 && query.tab === "payout") return { kind: "payout" };
    if (b === "settings" && s.length === 2 && query.tab === "notifications") return { kind: "notificationSettings" };
    return null;
  }
  if (a === "w" && s.length === 2 && b && HANDLE.test(b)) return { kind: "welperHandle", handle: b, ...profileSource(query.src) };
  if (a === "welper" && s.length === 2 && b && ID.test(b)) return { kind: "welper", welperId: b, ...profileSource(query.src) };
  if (a === "verification" && s.length === 1) return { kind: "verifyEmail" };
  return null;
}

/**
 * Target for a push notification's `data` (as sent by the BFF's
 * NotificationService). Never null: anything unknown opens the home screen.
 */
export function notificationTarget(data: Record<string, unknown> | null | undefined): AppLinkTarget {
  const str = (key: string) => {
    const value = data?.[key];
    return typeof value === "string" && value ? value : undefined;
  };
  const bookingId = str("bookingId");
  const validBooking = bookingId && ID.test(bookingId) ? bookingId : undefined;

  if (str("category") === "message" && validBooking) return { kind: "chat", bookingId: validBooking };
  if (str("kind") === "payout_transferred") return { kind: "payout" };
  if (validBooking) return { kind: "booking", bookingId: validBooking };
  return parseAppLink(str("url")) ?? { kind: "home" };
}
