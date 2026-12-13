"use client";

import { Button, Flex, Text } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminErrorCallout, AdminSuccessCallout } from "@/components/admin-callout";
import {
  approvePayoutBatch,
  buildPayoutBatch,
  refreshPaymentRecovery,
  refreshPendingPayoutFees,
  resumePayoutBatch,
  retryPayoutTax,
} from "@/lib/services/admin-payouts-service";
import { formatAdminMoneyCents } from "@/lib/admin-format";
import { formatPayoutDate, payoutToday } from "@/lib/payout-dates";

export function PayoutBuildAction({
  payoutDate,
  existingBatchId,
  existingBatchStatus,
}: {
  payoutDate: string;
  existingBatchId: string | null;
  existingBatchStatus: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onBuild() {
    setError(null);
    setLoading(true);
    try {
      const batch = await buildPayoutBatch(payoutDate);
      router.push(`/payouts/${batch.id}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to build batch");
    } finally {
      setLoading(false);
    }
  }

  const canBuild = !existingBatchId || existingBatchStatus === "review";

  return (
    <Flex direction="column" gap="2">
      {error ? <AdminErrorCallout message={error} /> : null}
      <Flex gap="2" align="center" wrap="wrap">
        <Button type="button" disabled={loading || !canBuild} onClick={() => void onBuild()}>
          {existingBatchId ? "Refresh batch" : "Build batch"}
        </Button>
        {existingBatchId ? (
          <Text size="2" color="gray">
            Existing batch:{" "}
            <a href={`/payouts/${existingBatchId}`} style={{ color: "inherit" }}>
              {existingBatchId.slice(0, 8)}…
            </a>{" "}
            ({existingBatchStatus ?? "unknown"})
          </Text>
        ) : null}
        {!canBuild ? (
          <Text size="2" color="gray">
            Batch is already approved or executing and cannot be rebuilt.
          </Text>
        ) : null}
      </Flex>
    </Flex>
  );
}

export function PayoutFeeRefreshAction() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const result = await refreshPendingPayoutFees();
      setMessage(
        `Checked ${result.scanned} pending line(s); ${result.recovered} recovered, ${result.stillPending} still pending.`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fee refresh failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="2" align="start">
      {error ? <AdminErrorCallout message={error} /> : null}
      {message ? <AdminSuccessCallout message={message} /> : null}
      <Button type="button" variant="soft" disabled={loading} onClick={() => void refresh()}>
        {loading ? "Refreshing..." : "Refresh pending Stripe fees"}
      </Button>
    </Flex>
  );
}

export function PayoutTaxRetryAction() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const result = await retryPayoutTax();
      setMessage(
        `Tax retry checked ${result.scanned} transaction(s) and ${result.reversalScanned} reversal(s); ${result.recovered + result.reversalRecovered} recovered.`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tax retry failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="2" align="start">
      {error ? <AdminErrorCallout message={error} /> : null}
      {message ? <AdminSuccessCallout message={message} /> : null}
      <Button type="button" variant="soft" disabled={loading} onClick={() => void retry()}>
        {loading ? "Retrying..." : "Retry Stripe Tax tasks"}
      </Button>
    </Flex>
  );
}

export function PayoutRecoveryRefreshAction({ stripeTransferId }: { stripeTransferId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      await refreshPaymentRecovery(stripeTransferId);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery refresh failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="1" align="start">
      {error ? <AdminErrorCallout message={error} /> : null}
      <Button type="button" variant="soft" size="1" disabled={loading} onClick={() => void refresh()}>
        {loading ? "Refreshing..." : "Refresh from Stripe"}
      </Button>
    </Flex>
  );
}

export function PayoutApproveAction({
  batchId,
  payoutDate,
  initialToday,
  status,
  totalWelperNetCents,
  welperCount,
  blockedWelpers,
}: {
  batchId: string;
  payoutDate: string;
  initialToday: string;
  status: string;
  totalWelperNetCents: number;
  welperCount: number;
  blockedWelpers: number;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [today, setToday] = useState(initialToday);

  useEffect(() => {
    const updateToday = () => setToday(payoutToday());
    const timer = window.setInterval(updateToday, 60_000);
    window.addEventListener("focus", updateToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateToday);
    };
  }, []);

  const dateReached = payoutDate <= today;
  // totalWelperNetCents and welperCount cover only the welpers who can be paid.
  const canApprove = status === "review" && dateReached && totalWelperNetCents > 0;
  const blockedNotice =
    totalWelperNetCents > 0
      ? `${blockedWelpers} welper(s) cannot be paid now: Stripe payouts are not enabled on their accounts. They will be left out and stay pending for the next batch.`
      : `No welper in this batch can be paid: Stripe payouts are not enabled on their accounts.`;

  async function onApprove() {
    if (!canApprove) return;
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const batch = await approvePayoutBatch(batchId);
      const summary = batch.executionSummary as
        | {
            transfers?: Array<{
              welperId: string;
              transferId?: string;
              error?: string;
            }>;
            leftOut?: Array<{ welperId: string }>;
          }
        | null
        | undefined;
      const transfers = summary?.transfers ?? [];
      const succeeded = transfers.filter((t) => t.transferId && !t.error).length;
      const failed = transfers.filter((t) => t.error).length;
      const leftOut = summary?.leftOut?.length ?? 0;
      const leftOutNote = leftOut > 0 ? ` ${leftOut} welper(s) left out; their bookings stay pending.` : "";
      if (batch.status === "partial") {
        setSuccess(`Batch partial: ${succeeded} transfer(s) succeeded, ${failed} failed. Review details below.`);
      } else if (batch.status === "failed") {
        setSuccess(`Batch failed: no transfers completed (${failed} failure(s)).`);
      } else {
        setSuccess(`Batch ${batch.status}: ${succeeded} transfer(s) completed.${leftOutNote}`);
      }
      setConfirmOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approve failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="2">
      {error ? <AdminErrorCallout message={error} /> : null}
      {success ? <AdminSuccessCallout message={success} /> : null}
      {status === "review" && !dateReached ? (
        <Text size="2" color="gray" role="status">
          Available {formatPayoutDate(payoutDate)} (Toronto). To catch up on a missed Monday, change the payout date below.
        </Text>
      ) : null}
      {status === "review" && blockedWelpers > 0 ? <AdminErrorCallout message={blockedNotice} /> : null}
      {!confirmOpen ? (
        <Button type="button" disabled={!canApprove || loading} onClick={() => setConfirmOpen(true)}>
          Approve &amp; Transfer
        </Button>
      ) : (
        <Flex direction="column" gap="2" className="admin-card" style={{ padding: "1rem", maxWidth: 480 }}>
          <Text weight="medium">Confirm Stripe transfers</Text>
          <Text size="2" color="gray">
            Transfer {formatAdminMoneyCents(totalWelperNetCents, "CAD")} to {welperCount} welper
            {welperCount === 1 ? "" : "s"} via Stripe Connect. This cannot be undone automatically.
          </Text>
          {blockedWelpers > 0 ? (
            <Text size="2" color="gray">
              {blockedWelpers} welper{blockedWelpers === 1 ? "" : "s"} will be left out and stay pending.
            </Text>
          ) : null}
          <Flex gap="2">
            <Button type="button" disabled={loading || !canApprove} onClick={() => void onApprove()}>
              Confirm transfer
            </Button>
            <Button type="button" variant="soft" disabled={loading} onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
          </Flex>
        </Flex>
      )}
    </Flex>
  );
}

type TransferOutcome = { welperId: string; transferId?: string; error?: string; adopted?: boolean; note?: string };

/**
 * Shown on a batch left in `executing`. The backend allows a resume only once
 * the transfer run has recorded no progress for a while (`resumable`).
 */
export function PayoutResumeAction({ batchId, resumable }: { batchId: string; resumable: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function onResume() {
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const batch = await resumePayoutBatch(batchId);
      const transfers = (batch.executionSummary as { transfers?: TransferOutcome[] } | null)?.transfers ?? [];
      const succeeded = transfers.filter((t) => t.transferId && !t.error).length;
      const failed = transfers.filter((t) => t.error).length;
      const adopted = transfers.filter((t) => t.adopted).length;
      const toCheck = transfers.filter((t) => t.note).length;
      setSuccess(
        `Batch ${batch.status}: ${succeeded} welper(s) paid, ${failed} failed.` +
          (adopted > 0 ? ` ${adopted} transfer(s) were already in Stripe and were recorded, not sent again.` : "") +
          (toCheck > 0 ? ` ${toCheck} of them should be checked in Stripe Dashboard.` : ""),
      );
      setConfirmOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resume failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="2" style={{ maxWidth: 480 }}>
      {error ? <AdminErrorCallout message={error} /> : null}
      {success ? <AdminSuccessCallout message={success} /> : null}
      {!resumable && !success ? (
        <Text size="2" color="gray" role="status">
          Transfers are running. If this batch stays in executing, reload the page: a Resume button appears 10 minutes
          after the last recorded progress.
        </Text>
      ) : null}
      {resumable && !confirmOpen ? (
        <>
          <Text size="2" color="gray">
            The transfer run stopped before it finished. Resuming pays only the welpers who have no transfer yet.
          </Text>
          <Button type="button" disabled={loading} onClick={() => setConfirmOpen(true)}>
            Resume transfers
          </Button>
        </>
      ) : null}
      {resumable && confirmOpen ? (
        <Flex direction="column" gap="2" className="admin-card">
          <Text weight="medium">Resume Stripe transfers</Text>
          <Text size="2" color="gray">
            Stripe is checked first for transfers this batch already made. Those are recorded, not sent again. Welpers
            who are already paid are not touched.
          </Text>
          <Flex gap="2">
            <Button type="button" disabled={loading} onClick={() => void onResume()}>
              {loading ? "Resuming..." : "Confirm resume"}
            </Button>
            <Button type="button" variant="soft" disabled={loading} onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
          </Flex>
        </Flex>
      ) : null}
    </Flex>
  );
}
