import type { WelperEarningItem, WelperEarningStatus } from "@welpco/api-client/services/stripe-connect-service";
import type { SemanticRole } from "@welpco/ui-native";

export const EARNING_TONE: Record<WelperEarningStatus, SemanticRole> = {
  paid: "success",
  scheduled: "info",
  pending: "neutral",
  delayed: "warning",
  on_hold: "warning",
};

/** The date that matters for a line: when it was paid, else when it is expected. */
export function earningDate(item: Pick<WelperEarningItem, "status" | "paidAt" | "expectedPayoutDate">): {
  kind: "paid" | "expected";
  /** `YYYY-MM-DD`. */
  date: string;
} | null {
  if (item.status === "paid") {
    return item.paidAt ? { kind: "paid", date: item.paidAt.slice(0, 10) } : null;
  }
  if (item.status === "on_hold") return null;
  return item.expectedPayoutDate ? { kind: "expected", date: item.expectedPayoutDate } : null;
}
