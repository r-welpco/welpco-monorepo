"use client";

import { Badge, type Tone } from "@/components/next/ui";
import { useDisputeStatusLabel } from "@/lib/i18n/dispute-labels";
import type { DisputeItem } from "@/lib/services/dispute-service";

type DisputeStatus = DisputeItem["status"];

/** Same meaning per status as the classic badge: waiting, done, closed, urgent. */
const STATUS_TONE: Record<string, Tone> = {
  open: "amber",
  "in-review": "amber",
  resolved: "green",
  closed: "gray",
  escalated: "red",
  withdrawn: "gray",
};

export function DisputeStatusPill({ status }: { status: DisputeStatus }) {
  const statusLabel = useDisputeStatusLabel();
  return <Badge tone={STATUS_TONE[status] ?? "gray"}>{statusLabel(status)}</Badge>;
}
