import type { StripeConnectStatusDto } from "@/lib/services/stripe-connect-service";
import type { WelperEarningItem, WelperEarningStatus } from "@/lib/services/payout-service";
import type { Tone } from "@/components/next/ui";
import type { PanelTone } from "@/components/next/ui/panel";

/** Same reading of the payout ledger and Stripe Connect status as the mobile app. */

export const EARNING_TONE: Record<WelperEarningStatus, Tone> = {
  paid: "green",
  scheduled: "gray",
  pending: "gray",
  delayed: "amber",
  on_hold: "amber",
};

/** The date that matters for a line: when it was paid, else when it is expected. */
export function earningDate(
  item: Pick<WelperEarningItem, "status" | "paidAt" | "expectedPayoutDate">,
): { kind: "paid" | "expected"; /** `YYYY-MM-DD` */ date: string } | null {
  if (item.status === "paid") {
    return item.paidAt ? { kind: "paid", date: item.paidAt.slice(0, 10) } : null;
  }
  if (item.status === "on_hold") return null;
  return item.expectedPayoutDate ? { kind: "expected", date: item.expectedPayoutDate } : null;
}

/**
 * - notConnected: no Stripe account yet.
 * - actionNeeded: onboarding started but unfinished, or Stripe wants more.
 * - inReview: everything submitted; Stripe has not enabled payments yet.
 * - connected: charges and payouts enabled.
 */
export type PayoutState = "notConnected" | "actionNeeded" | "inReview" | "connected";

export function payoutState(status: StripeConnectStatusDto | null | undefined): PayoutState {
  if (!status?.hasAccount) return "notConnected";
  if (status.chargesEnabled && status.payoutsEnabled) return "connected";
  if (status.onboardingComplete && status.detailsSubmitted) return "inReview";
  return "actionNeeded";
}

export const PAYOUT_TONE: Record<PayoutState, PanelTone> = {
  notConnected: "gray",
  actionNeeded: "amber",
  inReview: "gray",
  connected: "green",
};
