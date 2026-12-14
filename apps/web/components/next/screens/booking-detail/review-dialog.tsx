"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { RatingFormLabels } from "@welpco/ui";

import { Btn, Callout, Textarea } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { StarsInput } from "@/components/next/ui/stars";

const COMMENT_MAX = 2000;
const COMMENT_MIN = 10;
const COUNTER_FROM = Math.floor(COMMENT_MAX * 0.9);

export interface ReviewValues {
  rating: number;
  comment: string;
}

function ReviewForm({
  formId,
  labels,
  defaultValues,
  pending,
  error,
  onSubmit,
}: {
  formId: string;
  labels: RatingFormLabels;
  defaultValues?: Partial<ReviewValues>;
  pending: boolean;
  error?: string | null;
  onSubmit: (values: ReviewValues) => void | Promise<void>;
}) {
  const t = useTranslations("next.bookingDetail.review");
  const ratingLabelId = useId();
  const commentId = useId();
  const [rating, setRating] = useState(defaultValues?.rating ?? 0);
  const [comment, setComment] = useState(defaultValues?.comment ?? "");
  const [tried, setTried] = useState(false);

  const trimmed = comment.trim();
  const ratingError = rating < 1 ? labels.validation.ratingRequired : null;
  const commentError =
    comment.length > COMMENT_MAX
      ? labels.validation.commentMax(COMMENT_MAX)
      : trimmed.length > 0 && trimmed.length < COMMENT_MIN
        ? labels.validation.commentMin
        : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (ratingError || commentError || pending) return;
    void onSubmit({ rating, comment });
  }

  return (
    <form id={formId} className="nx-col nx-gap-4" onSubmit={submit} noValidate>
      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : null}
      <div className="nx-field">
        <span id={ratingLabelId} className="nx-label">
          {labels.ratingLabel}
        </span>
        <StarsInput
          value={rating}
          onChange={setRating}
          labelledBy={ratingLabelId}
          starLabel={(count) => (count > 1 ? labels.starAriaPlural(count) : labels.starAria(count))}
          caption={(value) => (value === 0 ? t("pick") : t(`word.${value as 1 | 2 | 3 | 4 | 5}`))}
          invalid={tried && !!ratingError}
          disabled={pending}
        />
        {tried && ratingError ? (
          <span className="nx-error" role="alert">
            {ratingError}
          </span>
        ) : null}
      </div>
      <div className="nx-field">
        <label htmlFor={commentId} className="nx-label">
          {labels.commentLabel}
        </label>
        <Textarea
          id={commentId}
          rows={4}
          value={comment}
          maxLength={COMMENT_MAX}
          placeholder={labels.commentPlaceholder}
          disabled={pending}
          aria-invalid={tried && commentError ? true : undefined}
          onChange={(event) => setComment(event.target.value)}
        />
        <span className="nx-row nx-between nx-gap-3">
          {tried && commentError ? (
            <span className="nx-error" role="alert">
              {commentError}
            </span>
          ) : (
            <span />
          )}
          {comment.length >= COUNTER_FROM ? (
            <span className="nx-hint" aria-live="polite">
              {labels.charactersLeft(COMMENT_MAX - comment.length)}
            </span>
          ) : null}
        </span>
      </div>
    </form>
  );
}

/** Leave or edit a review: stars first, then an optional comment. */
export function ReviewDialog({
  open,
  onClose,
  title,
  description,
  labels,
  defaultValues,
  submitLabel,
  cancelLabel,
  pending,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  labels: RatingFormLabels;
  defaultValues?: Partial<ReviewValues>;
  submitLabel?: string;
  cancelLabel: string;
  pending: boolean;
  error?: string | null;
  onSubmit: (values: ReviewValues) => void | Promise<void>;
}) {
  const formId = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      description={description}
      busy={pending}
      footer={
        <>
          <Btn variant="secondary" disabled={pending} onClick={onClose}>
            {cancelLabel}
          </Btn>
          <Btn type="submit" form={formId} loading={pending}>
            {submitLabel ?? labels.submit}
          </Btn>
        </>
      }
    >
      {/* Mounted only while open, so each opening starts from the saved review. */}
      <ReviewForm
        formId={formId}
        labels={labels}
        defaultValues={defaultValues}
        pending={pending}
        error={error}
        onSubmit={onSubmit}
      />
    </Dialog>
  );
}
