"use client";

import { Button } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAdminReview } from "@/lib/services/admin-reviews-service";

export function DeleteReviewButton({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm("Delete this review? This cannot be undone.")) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAdminReview(reviewId);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="1" variant="soft" color="red" onClick={remove} disabled={busy}>
        {busy ? "Deleting…" : "Delete"}
      </Button>
      {error ? (
        <span role="alert" className="err">
          {error}
        </span>
      ) : null}
    </>
  );
}
