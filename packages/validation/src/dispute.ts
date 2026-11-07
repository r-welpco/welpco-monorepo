import { z } from "zod";
import { fillTemplate } from "./format";

/**
 * Report-a-problem form, mirroring `@welpco/ui` DisputeForm and the BFF
 * CreateDisputeDto (subject 5–255, category enum, description ≤5000).
 */

/** Same values as the BFF `disputes.category` column. */
export const DISPUTE_CATEGORIES = ["no_show", "quality", "overcharge", "safety", "other"] as const;
export type DisputeCategory = (typeof DISPUTE_CATEGORIES)[number];

export const DISPUTE_SUBJECT_MIN = 5;
export const DISPUTE_SUBJECT_MAX = 255;
export const DISPUTE_DESCRIPTION_MAX = 5000;

export interface DisputeMessages {
  /** Template may use `{min}`. */
  subjectMin: string;
  /** Template with `{max}`. */
  subjectMax: string;
  categoryRequired: string;
  /** Template with `{max}`. */
  descriptionMax: string;
}

export function createDisputeSchema(m: DisputeMessages) {
  return z.object({
    subject: z
      .string()
      .trim()
      .min(DISPUTE_SUBJECT_MIN, fillTemplate(m.subjectMin, { min: DISPUTE_SUBJECT_MIN }))
      .max(DISPUTE_SUBJECT_MAX, fillTemplate(m.subjectMax, { max: DISPUTE_SUBJECT_MAX })),
    category: z.enum(DISPUTE_CATEGORIES, { errorMap: () => ({ message: m.categoryRequired }) }),
    description: z
      .string()
      .max(DISPUTE_DESCRIPTION_MAX, fillTemplate(m.descriptionMax, { max: DISPUTE_DESCRIPTION_MAX }))
      .optional(),
  });
}

export type DisputeFormValues = z.infer<ReturnType<typeof createDisputeSchema>>;
