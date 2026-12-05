/** Payout overview on the Payouts screen. Pure, so it is unit tested. */
import type { WelperEarningsSummary } from "@welpco/api-client/services/stripe-connect-service";

export interface PayoutBankAccount {
  bankName: string | null;
  last4: string;
}

/** Which wording the bank line uses. */
export function bankLine(
  bank: PayoutBankAccount | null | undefined,
): { key: "bankNamed"; bank: string; last4: string } | { key: "bankEnding"; last4: string } | { key: "bankUnknown" } {
  if (!bank?.last4) return { key: "bankUnknown" };
  const name = bank.bankName?.trim();
  return name ? { key: "bankNamed", bank: name, last4: bank.last4 } : { key: "bankEnding", last4: bank.last4 };
}

/** The next payout, when one is scheduled with money in it. */
export function nextPayout(
  summary: Pick<WelperEarningsSummary, "nextPayoutDate" | "nextPayoutCents"> | null | undefined,
): { date: string; cents: number } | null {
  if (!summary?.nextPayoutDate || summary.nextPayoutCents <= 0) return null;
  return { date: summary.nextPayoutDate, cents: summary.nextPayoutCents };
}
