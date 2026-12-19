"use client";

import { Button, Flex } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { formatAdminMoneyCents } from "@/lib/admin-format";
import { useState } from "react";
import { AdminErrorCallout, AdminInfoCallout } from "@/components/admin-callout";
import { acceptConfirmedDisputeRefund, reconcileDisputeRefund } from "@/lib/services/dispute-service";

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

/** Shown on a finance exception: Stripe refunded more than the recorded decision. */
export function AcceptRefundedAmountAction({ disputeId, amountCents, currency }: { disputeId: string; amountCents: number; currency: string }) {
  const amount = formatAdminMoneyCents(amountCents, currency);
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setStep("saving");
    setError(null);
    try {
      await acceptConfirmedDisputeRefund(disputeId, amountCents);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The decision could not be updated");
    } finally {
      setStep("idle");
    }
  }

  return (
    <Flex direction="column" gap="2" align="start">
      {error ? <AdminErrorCallout message={error} /> : null}
      {step === "idle" ? (
        <Button type="button" variant="soft" onClick={() => setStep("confirm")}>
          Record {amount} as the decision
        </Button>
      ) : (
        <>
          <AdminInfoCallout message={`The decision becomes a ${amount} refund, the amount Stripe already returned. No money moves. This is recorded in the audit log.`} />
          <Flex gap="2">
            <Button type="button" disabled={step === "saving"} onClick={() => void accept()}>
              {step === "saving" ? "Saving..." : "Confirm"}
            </Button>
            <Button type="button" variant="soft" disabled={step === "saving"} onClick={() => setStep("idle")}>
              Keep the exception
            </Button>
          </Flex>
        </>
      )}
    </Flex>
  );
}
