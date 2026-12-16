import type { AdminTimelineEvent } from "@/components/admin-timeline";
import type { DisputeItem, DisputeStatusApi } from "@/lib/services/dispute-service";

export const disputeStates = {
  open: { label: "Open", canResolve: true, message: "Review the evidence and choose an outcome." },
  "in-review": { label: "In review", canResolve: true, message: "Finish the investigation before recording a decision." },
  escalated: { label: "Escalated", canResolve: false, message: "Escalated for specialist review. Follow up with the administrator handling the escalation. Resolution is unavailable in this state." },
  "awaiting-refund": { label: "Awaiting refund", canResolve: false, message: "Decision recorded. Check the remaining refund in Stripe, then refresh the case to confirm payment." },
  "awaiting-recovery": { label: "Awaiting recovery", canResolve: false, message: "The refund is confirmed. Finance must verify the outstanding transfer reversal in Stripe." },
  resolved: { label: "Resolved", canResolve: false, message: "Resolution complete. No further decision is needed." },
  closed: { label: "Closed", canResolve: false, message: "This case is closed. No further decision is available." },
  withdrawn: { label: "Withdrawn", canResolve: false, message: "The filer withdrew this case. No decision is required." },
} satisfies Record<DisputeStatusApi, { label: string; canResolve: boolean; message: string }>;

export function partialRefundCents(input: string, available: number): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(input.trim())) return null;
  const [whole, fraction = ""] = input.trim().split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= available ? cents : null;
}

export function buildDisputeTimeline(dispute: DisputeItem): AdminTimelineEvent[] {
  const events: AdminTimelineEvent[] = [
    { id: "filed", label: "Dispute filed", timestamp: dispute.createdAt },
  ];

  if (dispute.response?.respondedAt) {
    events.push({ id: "response", label: "Response received", timestamp: dispute.response.respondedAt });
  }
  if (dispute.resolution?.stripeLastSyncedAt) {
    events.push({ id: "sync", label: "Stripe balance checked", timestamp: dispute.resolution.stripeLastSyncedAt });
  }
  if (dispute.recoveryTask?.createdAt) {
    events.push({ id: "recovery", label: "Transfer recovery opened", timestamp: dispute.recoveryTask.createdAt });
  }
  if (dispute.updatedAt && !events.some(event => event.timestamp === dispute.updatedAt) && dispute.updatedAt !== dispute.resolution?.resolvedAt) {
    events.push({ id: "updated", label: "Last updated", timestamp: dispute.updatedAt });
  }

  if (dispute.resolution?.resolvedAt) {
    events.push({
      id: "decision",
      label: "Decision recorded",
      timestamp: dispute.resolution.resolvedAt,
      tone: dispute.status === "resolved" ? "success" : "default",
    });
  }

  return events.sort((a, b) => {
    const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    return ta - tb;
  });
}

export function disputeParties({ customer, welper, filerType }: DisputeItem) {
  switch (filerType.toLowerCase()) {
    case "customer": return { filer: customer, other: welper };
    case "welper": return { filer: welper, other: customer };
    default: return {};
  }
}
