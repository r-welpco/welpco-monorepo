"use client";

import { CaseWorkspace } from "./case-workspace";
import { CaseFooter } from "./case-footer";
import { useQuery } from "@tanstack/react-query";
import { Button, Card, Flex, Text, TextArea } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AdminErrorCallout, AdminInfoCallout, AdminSuccessCallout } from "@/components/admin-callout";
import { nativeInputProps, nativeSelectProps } from "@/components/native-form-field";
import { partialRefundCents } from "@/lib/dispute-detail-utils";
import {
  createDisputeResolution,
  getDisputeById,
  getRefundPreview,
  type CreateDisputeResolutionParams,
  type DisputeResolutionType,
  type DisputeItem,
} from "@/lib/services/dispute-service";

const decisions = {
  refund: "Full refund",
  partial_refund: "Partial refund",
  warning: "Warning",
  no_action: "No action",
  closed: "Close dispute",
} satisfies Record<DisputeResolutionType, string>;

export function ResolutionForm({ dispute, captured, children }: { dispute: DisputeItem; captured: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const cancelled = dispute.bookingStatus === "cancelled" || dispute.bookingCancelledWithOpenDispute;
  const [resolutionType, setType] = useState<DisputeResolutionType | "">("");
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState("");
  const [cancel, setCancel] = useState(false);
  const [review, setReview] = useState<CreateDisputeResolutionParams | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");

  const [stale, setStale] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const dirty = !result && !!(resolutionType || notes || cancel);
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function protect(event: MouseEvent) {
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || link.target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey ||
          event.altKey || event.button !== 0 || link.protocol === "mailto:" ||
          (link.pathname === location.pathname && link.search === location.search)) return;
      if (!window.confirm("Discard this unsaved decision and leave the case?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    document.addEventListener("click", protect, true);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("click", protect, true);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);

  const refund = resolutionType === "refund" || resolutionType === "partial_refund";
  const partial = resolutionType === "partial_refund";
  const preview = useQuery({
    queryKey: ["refund-preview", dispute.id],
    queryFn: () => getRefundPreview(dispute.id),
    enabled: refund && !review && !result,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  });
  const balance = preview.data;
  const money = (cents: number) => new Intl.NumberFormat("en-CA", {
    style: "currency", currency: review?.expectedCurrency ?? balance?.currency ?? "CAD", currencyDisplay: "code",
  }).format(cents / 100);
  const outcome = cancelled ? "The booking stays cancelled."
    : cancel ? "The booking will be cancelled."
    : refund ? "The booking will be completed after Stripe confirmation."
    : "The booking will be completed, or return to in progress if a receipt is still needed.";

  function reviewDecision() {
    if (!resolutionType || (refund && (!balance || preview.isFetching || preview.isError))) return;
    const body: CreateDisputeResolutionParams = {
      expectedUpdatedAt: dispute.updatedAt,
      expectedBookingStatus: dispute.bookingStatus,
      resolutionType,
      bookingOutcome: cancelled || cancel ? "cancelled" : "completed",
      notes: notes.trim() || undefined,
    };
    if (refund && balance) {
      body.expectedRefundableCents = balance.refundableCents;
      body.expectedCurrency = balance.currency;
      if (partial) {
        const cents = partialRefundCents(amount, balance.refundableCents);
        if (cents === null) {
          setError(`Enter a positive amount up to ${money(balance.refundableCents)} with at most two decimal places.`);
          return;
        }
        body.refundAmount = cents / 100;
      }
    }
    setError("");
    setReview(body);
  }

  async function confirmDecision(checkOnly = false) {
    if (!review || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setError("");
    function changed(latest: DisputeItem) {
      if (latest.resolution || latest.status !== dispute.status || latest.updatedAt !== review?.expectedUpdatedAt ||
          latest.bookingStatus !== review.expectedBookingStatus) {
        if (latest.resolution || latest.status !== dispute.status) {
          setResult("The case status changed. Check the latest outcome before taking action.");
          router.refresh();
        } else {
          setStale(true);
        }
        return true;
      }
      return false;
    }
    let sent = false;
    try {
      if (changed(await getDisputeById(dispute.id))) return;
      if (checkOnly) {
        setUnknown(false);
        setReview(null);
        setError("No decision is recorded yet. Check the details before reviewing again.");
        return;
      }
      if (refund) {
        const current = await getRefundPreview(dispute.id);
        if (current.refundableCents !== review.expectedRefundableCents || current.currency !== review.expectedCurrency) {
          throw new Error("The refundable balance changed. Review the new balance.");
        }
      }
      sent = true;
      const response = await createDisputeResolution(dispute.id, review);
      setResult(response.stripeRefund.status === "pending"
        ? "Decision recorded. Verify the remaining amount in Stripe before issuing funds."
        : "Decision recorded. Checking the booking outcome…");
      router.refresh();
    } catch (err) {
      if (sent) {
        try {
          if (changed(await getDisputeById(dispute.id))) return;
        } catch {
          setUnknown(true);
          return;
        }
      }
      setError((err instanceof Error ? err.message : "The review could not be verified.") +
        (sent ? " No decision is on file yet. Review again before submitting." : ""));
      if (!checkOnly) {
        setReview(null);
        if (refund) void preview.refetch();
      }
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  const target = partial && balance ? partialRefundCents(amount, balance.refundableCents)
    : refund ? balance?.refundableCents : null;
  const summary = <>
    {captured}
    {resolutionType && !result && !unknown && !stale &&
      <span>Draft <strong>{target != null ? money(target) : decisions[resolutionType]}</strong></span>}
    <a href="#decision">Go to decision ↓</a>
  </>;
  return <CaseWorkspace summary={summary} decision={renderDecision()}>{children}</CaseWorkspace>;

  function renderDecision() {
    if (stale) return <Flex direction="column" gap="3">
      <AdminErrorCallout message="The case or booking changed. Review the latest details before deciding." />
      {notes && <Text size="2">Your unsaved notes · {notes}</Text>}
      <Button onClick={() => router.refresh()}>Discard draft and load latest case</Button>
    </Flex>;

    if (result) return <>
      {refund ? <AdminInfoCallout message={result} /> : <AdminSuccessCallout message={result} />}
      <CaseFooter />
    </>;

    if (unknown) return <Flex direction="column" gap="3">
      <AdminErrorCallout message="Submission uncertain. Check the recorded outcome before doing anything in Stripe." />
      <Button disabled={loading} onClick={() => void confirmDecision(true)}>Check recorded outcome</Button>
    </Flex>;

    if (review) {
      const target = review.refundAmount != null ? Math.round(review.refundAmount * 100) : review.expectedRefundableCents;
      return (
        <>
          <Card size="2" title="Review decision">
            <Flex direction="column" gap="3" align="start">
              <Text weight="bold" role="status">{decisions[review.resolutionType]}{target != null && ` · ${money(target)}`}</Text>
              {review.expectedRefundableCents != null && (
                <AdminInfoCallout message={`Available balance ${money(review.expectedRefundableCents)}. This records a decision only. Issue the refund separately in Stripe and refresh the case to verify it.`} />
              )}
              <Text size="2">{outcome}</Text>
              {cancel && !cancelled && <Text size="2">Participants will see “Resolved as cancelled (dispute)”.</Text>}
              {target != null && <Text size="2">The customer’s refund is pending until confirmed. A prior welper transfer may need recovery.</Text>}
              {review.notes && <Text size="2" style={{ whiteSpace: "pre-wrap" }}>Staff only — {review.notes}</Text>}
              <Flex gap="3" wrap="wrap">
                <Button type="button" variant="soft" color="gray" disabled={loading} onClick={() => setReview(null)}>Edit decision</Button>
                <Button type="button" disabled={loading} onClick={() => void confirmDecision()}>
                  {loading ? "Recording…" : target != null ? `Record ${money(target)} refund decision` : "Confirm resolution"}
                </Button>
              </Flex>
            </Flex>
          </Card>
          {!loading && <CaseFooter />}
        </>
      );
    }

    return (
      <>
        <Card size="2" title="Resolve dispute">
          <form onSubmit={(e) => { e.preventDefault(); reviewDecision(); }}>
            <Flex direction="column" gap="3" style={{ maxWidth: 560 }}>
              <label htmlFor="resolution-type">Resolution type</label>
              <select id="resolution-type" required value={resolutionType} {...nativeSelectProps()}
                onChange={(e) => {
                  setType(e.target.value as DisputeResolutionType);
                  setAmount("");
                  setError("");
                }}>
                <option value="" disabled>Choose a decision</option>
                {Object.entries(decisions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {refund && (preview.isFetching ? <Text role="status">Checking Stripe balance…</Text>
                : preview.isError ? (
                  <AdminErrorCallout message={<>{preview.error.message} <Button type="button" variant="soft" onClick={() => void preview.refetch()}>Retry</Button></>} />
                ) : balance && <Text size="2">Refundable balance {money(balance.refundableCents)}</Text>)}
              {partial && (
                <>
                  <label htmlFor="refund-amount">Partial refund amount</label>
                  <input {...nativeInputProps()} id="refund-amount" inputMode="decimal" required placeholder="25.00"
                    value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} />
                </>
              )}
              {!cancelled && (
                <>
                  <label htmlFor="booking-outcome">Booking outcome</label>
                  <select id="booking-outcome" value={cancel ? "cancelled" : "completed"} {...nativeSelectProps()}
                    onChange={(e) => setCancel(e.target.value === "cancelled")}>
                    <option value="completed">Service stands</option>
                    <option value="cancelled">Cancel booking</option>
                  </select>
                </>
              )}
              {refund && <Text size="2">Review the latest capture first. Recording this decision does not send money.</Text>}
              <Text size="2" color="gray">{outcome}</Text>
              <label htmlFor="staff-notes">Internal notes</label>
              <TextArea id="staff-notes" value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="Visible only to staff" rows={3} />
              {error && <AdminErrorCallout message={error} />}
              <Button type="submit" disabled={!resolutionType || (refund && (!balance || preview.isError || preview.isFetching))}>
                Review decision
              </Button>
            </Flex>
          </form>
        </Card>
        <CaseFooter />
      </>
    );
  }
}
