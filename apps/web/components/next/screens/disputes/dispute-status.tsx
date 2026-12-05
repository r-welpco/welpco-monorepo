"use client";

import { useTranslations } from "next-intl";
import { Badge, type Tone } from "@/components/next/ui";
import { useDisputeStatusLabel } from "@/lib/i18n/dispute-labels";
import type { DisputeItem } from "@/lib/services/dispute-service";

type DisputeStatus = DisputeItem["status"];

/** Three plain words instead of one per backend status. */
export type DisputeGroup = "reviewing" | "closed" | "withdrawn";

const STATUS_GROUP: Record<string, DisputeGroup> = {
  open: "reviewing",
  "in-review": "reviewing",
  escalated: "reviewing",
  resolved: "closed",
  closed: "closed",
  withdrawn: "withdrawn",
};

const GROUP_TONE: Record<DisputeGroup, Tone> = {
  reviewing: "amber",
  closed: "gray",
  withdrawn: "gray",
};

/** Unknown statuses return null so callers can fall back to the raw label. */
export function disputeGroup(status: DisputeStatus): DisputeGroup | null {
  return STATUS_GROUP[status] ?? null;
}

export function DisputeStatusPill({ status }: { status: DisputeStatus }) {
  const t = useTranslations("next.disputes.status");
  const statusLabel = useDisputeStatusLabel();
  const group = disputeGroup(status);
  return (
    <Badge tone={group ? GROUP_TONE[group] : "gray"}>
      {group ? t(group) : statusLabel(status)}
    </Badge>
  );
}
