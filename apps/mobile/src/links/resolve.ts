/**
 * Where a link target goes for this account (docs/mobile-phase-4-plan.md,
 * P-D6). Pure apart from the two lookups it is given, so it is unit tested.
 */
import type { Href } from "expo-router";
import type { AppLinkTarget } from "@welpco/domain";
import type { ActingMode } from "@/auth/acting-role";

export interface LinkAccount {
  id: string;
  accountType: string;
  emailVerified: boolean;
}

export interface LinkLookups {
  /** The booking's participants (GET /bookings/:id). */
  booking: (bookingId: string) => Promise<{ customerId: string; welperId: string }>;
  /** Welper user id for a share handle. */
  welperIdForHandle: (handle: string) => Promise<string>;
}

export type LinkPlan =
  /**
   * Open `path` above the home tab of `mode` (switching modes first if needed).
   * `under` goes between the two, so closing `path` lands there.
   */
  | { type: "open"; mode: ActingMode | null; path: Href; under?: Href }
  /** Just the home tab (or a tab) of the current or given mode. */
  | { type: "tab"; mode: ActingMode | null; path: Href | null }
  | { type: "notFound" };

export function homeFor(mode: ActingMode): Href {
  return mode === "customer" ? "/explore" : "/today";
}

export function inboxFor(mode: ActingMode): Href {
  return mode === "customer" ? "/messages" : "/welper-messages";
}

export async function planLink(
  target: AppLinkTarget,
  account: LinkAccount,
  mode: ActingMode,
  lookups: LinkLookups,
): Promise<LinkPlan> {
  const isWelperAccount = account.accountType === "Welper";
  switch (target.kind) {
    case "home":
      return { type: "tab", mode: null, path: null };
    case "inbox":
      return { type: "tab", mode: null, path: inboxFor(mode) };
    case "chat":
      // The conversation works in either mode; no switch needed.
      return { type: "open", mode: null, path: { pathname: "/chat/[bookingId]", params: { bookingId: target.bookingId } } };
    case "booking": {
      const booking = await lookups.booking(target.bookingId);
      if (booking.welperId === account.id) {
        if (!isWelperAccount) return { type: "notFound" };
        return { type: "open", mode: "welper", path: { pathname: "/jobs/[id]", params: { id: target.bookingId } } };
      }
      if (booking.customerId !== account.id) return { type: "notFound" };
      return {
        type: "open",
        mode: "customer",
        path:
          target.view === "receipt"
            ? { pathname: "/bookings/[id]/receipt", params: { id: target.bookingId } }
            : { pathname: "/bookings/[id]", params: { id: target.bookingId } },
      };
    }
    case "welperHandle":
    case "welper": {
      const welperId =
        target.kind === "welper" ? target.welperId : await lookups.welperIdForHandle(target.handle);
      // Your own share link: your profile isn't something you book.
      if (welperId === account.id) return { type: "tab", mode: "welper", path: null };
      return { type: "open", mode: "customer", path: { pathname: "/welper/[id]", params: { id: welperId, src: target.src } } };
    }
    case "book": {
      // Nobody books themselves.
      if (target.welperId === account.id) return { type: "tab", mode: "welper", path: null };
      return {
        type: "open",
        mode: "customer",
        under: { pathname: "/welper/[id]", params: { id: target.welperId, ...target.search } },
        path: { pathname: "/book", params: { welperId: target.welperId, offeringId: target.offeringId, ...(target.typeId && { typeId: target.typeId }), ...target.search } },
      };
    }
    case "payout":
      if (!isWelperAccount) return { type: "tab", mode: null, path: null };
      return { type: "open", mode: "welper", path: "/account/payout" };
    case "notificationSettings":
      return { type: "open", mode: null, path: "/account/notifications" };
    case "verifyEmail":
      return account.emailVerified
        ? { type: "tab", mode: null, path: null }
        : { type: "open", mode: null, path: "/verify-email" };
    default:
      return { type: "notFound" };
  }
}
