/**
 * Report-a-problem form state: validation through the shared schema, plus
 * the submit gate that waits for photo uploads. Pure and tested.
 */
import {
  createDisputeSchema,
  DISPUTE_CATEGORIES,
  fieldErrors,
  type DisputeCategory,
  type DisputeMessages,
} from "@welpco/validation";
import type { CreateDisputeParams } from "@welpco/api-client/services/dispute-service";
import { evidencePayload, hasFailedUploads, hasPendingUploads, type EvidenceItem } from "./evidence-queue";

export { DISPUTE_CATEGORIES, type DisputeCategory };

export interface DisputeDraft {
  category: DisputeCategory | null;
  subject: string;
  description: string;
}

export type DisputeField = "category" | "subject" | "description";

export const EMPTY_DISPUTE_DRAFT: DisputeDraft = { category: null, subject: "", description: "" };

export type DisputeValidation =
  | { ok: true; params: CreateDisputeParams }
  | { ok: false; errors: Partial<Record<DisputeField, string>> };

/** Validates the draft and builds the `createDispute` body (trimmed, evidence keys attached). */
export function validateDisputeDraft(
  draft: DisputeDraft,
  evidence: readonly EvidenceItem[],
  messages: DisputeMessages,
): DisputeValidation {
  const parsed = createDisputeSchema(messages).safeParse({
    category: draft.category ?? undefined,
    subject: draft.subject,
    description: draft.description,
  });
  if (!parsed.success) return { ok: false, errors: fieldErrors<DisputeField>(parsed.error) };
  const description = parsed.data.description?.trim();
  const files = evidencePayload(evidence);
  return {
    ok: true,
    params: {
      category: parsed.data.category,
      subject: parsed.data.subject,
      ...(description ? { description } : {}),
      ...(files.length > 0 ? { evidence: files } : {}),
    },
  };
}

export type SubmitBlocker = "uploading" | "failedUploads" | null;

/** Why submit is blocked: photos still uploading, or failed ones to retry or remove first. */
export function submitBlocker(evidence: readonly EvidenceItem[]): SubmitBlocker {
  if (hasPendingUploads(evidence)) return "uploading";
  if (hasFailedUploads(evidence)) return "failedUploads";
  return null;
}

/** True when leaving would lose something the user typed or picked. */
export function isDraftDirty(draft: DisputeDraft, evidence: readonly EvidenceItem[]): boolean {
  return draft.category !== null || draft.subject.trim() !== "" || draft.description.trim() !== "" || evidence.length > 0;
}
