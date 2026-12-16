"use client";

import { Button, Flex } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { formatAdminMoneyCents } from "@/lib/admin-format";
import { useState } from "react";
import { AdminErrorCallout, AdminInfoCallout } from "@/components/admin-callout";
import { reconcileDisputeRefund } from "@/lib/services/dispute-service";

export function RefundReconcileAction({ disputeId, currency }: { disputeId: string; currency: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function reconcile() {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await reconcileDisputeRefund(disputeId);
      const confirmed = formatAdminMoneyCents(result.refundConfirmedCents ?? 0, currency);
      setSuccess(result.refundException || (result.refundTargetCents != null
        ? `Stripe refreshed. Confirmed ${confirmed} of ${formatAdminMoneyCents(result.refundTargetCents, currency)}.`
        : "Stripe refreshed. Check the case status."));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stripe refresh failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="2" align="start">
      {error ? <AdminErrorCallout message={error} /> : null}
      {success ? <AdminInfoCallout message={success} /> : null}
      <Button type="button" variant="soft" disabled={loading} onClick={() => void reconcile()}>
        {loading ? "Refreshing..." : "Refresh from Stripe"}
      </Button>
    </Flex>
  );
}
