"use client";

import { Button, Flex, Text } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminErrorCallout, AdminSuccessCallout } from "@/components/admin-callout";
import {
  approvePayoutBatch,
  getPayoutBatch,
  getPayoutUpcoming,
  type PayoutBatchReview,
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

  const [unknown, setUnknown] = useState(false);

  async function onBuild() {
    setError(null);
    setLoading(true);
    try {
      if (unknown) {
        const preview = await getPayoutUpcoming(payoutDate);
        if (preview.existingBatchId) {
          router.push("/payouts/" + preview.existingBatchId);
        } else {
          setUnknown(false);
          setError("No active batch found. Review the preview before building again.");
          router.refresh();
        }
        return;
      }
      const batch = await buildPayoutBatch(payoutDate);
      router.push(`/payouts/${batch.id}`);
      router.refresh();
    } catch (e) {
      setUnknown(true);
      setError((e instanceof Error ? e.message : "Batch unavailable.") + " Check for a saved batch before rebuilding.");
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
          {loading ? "Checking…" : unknown ? "Check saved batch" : existingBatchId ? "Rebuild batch" : "Build review batch"}
        </Button>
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

type DecisionState = "idle" | "confirm" | "unknown" | "changed" | "recorded";

export function PayoutDecision({ batch, initialToday }: { batch: PayoutBatchReview; initialToday: string }) {
  const router = useRouter();
  const [today, setToday] = useState(initialToday);
  const [step, setStep] = useState<DecisionState>("idle");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const submitting = useRef(false);
  const resume = batch.status === "executing";
  const ready = batch.welpers.filter(w => w.connectReady && w.welperNetCents > 0);
  const blocked = batch.welpers.filter(w => !w.connectReady && w.welperNetCents > 0);
  const amount = formatAdminMoneyCents(batch.readyCents, "CAD");
  const date = formatPayoutDate(batch.payoutDate);

  useEffect(() => {
    const update = () => setToday(payoutToday());
    const timer = setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);

  function inspect(latest: PayoutBatchReview) {
    if (latest.status !== batch.status || latest.reviewKey !== batch.reviewKey || (resume && !latest.resumable)) {
      setStep("changed");
      setMessage(latest.status !== batch.status
        ? `Recorded status is now ${latest.status}. Another operator or the transfer run may have updated this batch.`
        : "The batch changed. Check the date, amounts and destinations again before proceeding.");
      return false;
    }
    return true;
  }

  async function act() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (step !== "confirm") {
        if (!inspect(await getPayoutBatch(batch.id))) return;
        if (step === "unknown") {
          setMessage("No new outcome is recorded yet. Verify Stripe and review again before proceeding.");
          setStep("idle");
        } else setStep("confirm");
        return;
      }
      const result = resume ? await resumePayoutBatch(batch.id) : await approvePayoutBatch(batch.id, batch.reviewKey);
      setMessage(`Recorded status · ${result.status}. Check the individual transfers below.`);
      setStep("recorded");
      router.refresh();
    } catch (err) {
      if (step === "confirm") {
        try {
          if (!inspect(await getPayoutBatch(batch.id))) return;
        } catch {
          setStep("unknown");
          return;
        }
      }
      if (step !== "unknown") setStep("idle");
      setMessage((err instanceof Error ? err.message : "Could not verify the batch.") +
        (step === "confirm" ? " Status is unchanged. Check Stripe before reviewing again." : ""));
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  if (step === "changed" || step === "recorded") return <Flex direction="column" align="start" gap="2">
    <Text role="status">{message}</Text>
    <Button onClick={() => router.refresh()}>Load latest batch</Button>
  </Flex>;
  if (step === "unknown") return <Flex direction="column" align="start" gap="2">
    <AdminErrorCallout message="Outcome unknown. Do not resend transfers. Check the recorded batch status first." />
    <Button disabled={busy} onClick={() => void act()}>Check recorded outcome</Button>
  </Flex>;
  if (!resume && today < batch.payoutDate) return <Text>Approval opens {date} in Toronto.</Text>;
  if (!resume && (!batch.reviewKey || !ready.length || batch.readyCents <= 0 || batch.welpers.some(w =>
    w.lines.some(l => l.status !== "scheduled" || !!l.stripeTransferId)))) {
    return <Text>No transfers can be approved from this review. Check eligibility and refresh the batch.</Text>;
  }
  return <Flex direction="column" align="start" gap="3">
    {message && <AdminErrorCallout message={message} />}
    {step === "confirm" && <div role="status">
      <strong>{date} · {resume ? "Resume interrupted transfers" : `Send ${amount} to ${ready.length} ready account${ready.length === 1 ? "" : "s"}`}</strong>
      <p>{resume ? "Stripe will be checked for existing transfers first. Only unpaid lines can be sent."
        : `${blocked.length} excluded · ${formatAdminMoneyCents(batch.blockedCents, "CAD")} stays pending. Approval immediately starts Stripe transfers.`}</p>
    </div>}
    <Flex gap="2" wrap="wrap">
      {step === "confirm" && <Button variant="soft" color="gray" disabled={busy} onClick={() => setStep("idle")}>Cancel</Button>}
      <Button disabled={busy} onClick={() => void act()}>
        {busy ? step === "confirm" ? "Submitting…" : "Checking…"
          : step === "confirm" ? resume ? "Resume transfers" : `Approve and send ${amount}`
          : resume ? "Review interrupted run" : "Review transfers"}
      </Button>
    </Flex>
  </Flex>;
}
