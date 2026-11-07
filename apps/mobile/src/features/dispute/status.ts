import type { DisputeItem } from "@welpco/api-client/services/dispute-service";
import type { BadgeTone } from "@welpco/ui-native";

const TONES: Record<string, BadgeTone> = {
  open: "warning",
  "in-review": "info",
  escalated: "warning",
  resolved: "success",
  closed: "neutral",
  withdrawn: "neutral",
};

export function disputeStatusTone(status: string): BadgeTone {
  return TONES[status] ?? "neutral";
}

/** Still being handled: open, in review or escalated. */
export function isDisputeActive(dispute: Pick<DisputeItem, "status"> | null | undefined): boolean {
  return !!dispute && (dispute.status === "open" || dispute.status === "in-review" || dispute.status === "escalated");
}

/** A new report is possible when there's none, or the previous one was withdrawn. */
export function canFileNewDispute(dispute: Pick<DisputeItem, "status"> | null | undefined): boolean {
  return !dispute || dispute.status === "withdrawn";
}
