"use client";

import { useTranslations } from "next-intl";
import { EvidenceFiles } from "@/components/next/screens/booking-detail/evidence-files";
import { useDisputeLabels } from "@/lib/i18n/use-dashboard-labels";
import type { DisputeItem } from "@/lib/services/dispute-service";

/** The files attached to a report or to its answer; both people on the booking can open them. */
export function DisputeEvidence({ evidence }: { evidence: NonNullable<DisputeItem["evidence"]> }) {
  const t = useTranslations("next.disputes");
  const d = useDisputeLabels().detail;
  const files = evidence.flatMap((item) =>
    item.type === "file" && item.key ? [{ key: item.key, signedUrl: item.signedUrl }] : [],
  );
  // Anything that is not an uploaded file has nothing to open: say how many there are.
  if (files.length === 0) return <p className="nx-disputes-note">{d.evidenceCount(evidence.length)}</p>;
  return <EvidenceFiles files={files} nameOf={(_file, index) => t("attachmentName", { index: index + 1 })} />;
}
