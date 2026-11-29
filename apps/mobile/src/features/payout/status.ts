/**
 * Payout account state from Stripe Connect status (docs/mobile-phase-3-plan.md,
 * W-D5). Pure, so it is unit tested.
 */
import type { BadgeTone } from "@welpco/ui-native";

export interface ConnectStatus {
  hasAccount: boolean;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}

/**
 * - notConnected: no Stripe account yet.
 * - actionNeeded: onboarding started but unfinished, or Stripe wants more.
 * - inReview: everything submitted; Stripe hasn't enabled payments yet.
 * - connected: charges and payouts enabled.
 */
export type PayoutState = "notConnected" | "actionNeeded" | "inReview" | "connected";

export function payoutState(status: ConnectStatus | null | undefined): PayoutState {
  if (!status?.hasAccount) return "notConnected";
  if (status.chargesEnabled && status.payoutsEnabled) return "connected";
  if (status.onboardingComplete && status.detailsSubmitted) return "inReview";
  return "actionNeeded";
}

export const PAYOUT_TONE: Record<PayoutState, BadgeTone> = {
  notConnected: "neutral",
  actionNeeded: "warning",
  inReview: "info",
  connected: "success",
};

/** Primary button for each state. */
export type PayoutCta = "setUp" | "continue" | "review" | "manage";

export const PAYOUT_CTA: Record<PayoutState, PayoutCta> = {
  notConnected: "setUp",
  actionNeeded: "continue",
  inReview: "review",
  connected: "manage",
};
