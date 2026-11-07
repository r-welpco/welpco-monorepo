import { z } from "zod";
import { fillTemplate } from "./format";

/** Review form, mirroring `@welpco/ui` RatingForm (rating 1–5, optional comment 10–2000). */

export const REVIEW_COMMENT_MIN = 10;
export const REVIEW_COMMENT_MAX = 2000;

export interface ReviewMessages {
  ratingRequired: string;
  /** Non-empty comment shorter than 10 characters (after trim). Template may use `{min}`. */
  commentMin: string;
  /** Template with `{max}`. */
  commentMax: string;
}

export function createReviewSchema(m: ReviewMessages) {
  return z.object({
    rating: z
      .number({ invalid_type_error: m.ratingRequired, required_error: m.ratingRequired })
      .int(m.ratingRequired)
      .min(1, m.ratingRequired)
      .max(5, m.ratingRequired),
    comment: z
      .string()
      .max(REVIEW_COMMENT_MAX, fillTemplate(m.commentMax, { max: REVIEW_COMMENT_MAX }))
      .superRefine((val, ctx) => {
        const t = val.trim();
        if (t.length > 0 && t.length < REVIEW_COMMENT_MIN) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: fillTemplate(m.commentMin, { min: REVIEW_COMMENT_MIN }),
          });
        }
      }),
  });
}

export type ReviewFormValues = z.infer<ReturnType<typeof createReviewSchema>>;
