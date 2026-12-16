"use client";

import { Dialog, DialogContent } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { deleteAdminReview, type AdminReview } from "@/lib/services/admin-reviews-service";
import s from "@/components/collection.module.css";

export function DeleteReviewButton({ review }: { review: AdminReview }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const author = review.reviewer.name || review.reviewer.email || review.reviewerId;
  async function remove(form: HTMLFormElement) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await deleteAdminReview(review.id, String(new FormData(form).get("reason")));
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove this review.");
      setBusy(false);
      lock.current = false;
    }
  }
  return <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
    <button className={s.quiet} aria-label={`Moderate review by ${author}`} disabled={busy} onClick={() => setOpen(true)}>
      {busy ? "Removing…" : "Moderate"}
    </button>
    <DialogContent title="Remove this review?" description="Removal is permanent. The reason will appear in the staff audit log." maxWidth="500px">
      <form className={s.sheet} onSubmit={event => { event.preventDefault(); void remove(event.currentTarget); }}>
        <div className={s.stack}><strong>{author} · {review.rating} of 5</strong><p className={s.prose}>{review.comment || "No comment"}</p></div>
        {review.reviewerType === "customer" && <p>Removing this rating recalculates the welper’s score.</p>}
        <label>Reason for removal<select className="admin-input" name="reason" required defaultValue="">
          <option value="" disabled>Select a reason</option>
          <option value="spam">Spam or promotion</option><option value="privacy">Personal information</option>
          <option value="harassment">Abuse or harassment</option><option value="irrelevant">Unrelated to the booking</option>
        </select></label>
        {error && <p role="alert" className={s.notice}>{error}</p>}
        <div className={s.actions}>
          <button type="button" className={s.soft} disabled={busy} onClick={() => setOpen(false)}>Keep review</button>
          <button className={s.danger} disabled={busy}>{busy ? "Removing…" : "Remove permanently"}</button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
