"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  MIN_BOOKING_DURATION_MINUTES,
  RECEIPT_BILLING_STEP_MINUTES,
  receiptBillingDurationMinutes,
  snapReceiptBillingWindow,
} from "@/lib/booking/booking-pricing";
import { JobContext } from "@/components/next/ui/job-context";
import { Dialog } from "@/components/next/ui/dialog";
import { useServiceReceiptDraft } from "@/lib/hooks/use-bookings";
import { usePromoReceiptPricing } from "@/lib/hooks/use-promo-receipt-pricing";
import {
  useCustomerBookingDetailLabels,
  useDashboardCommonLabels,
  useWelperBookingDetailLabels,
} from "@/lib/i18n/use-dashboard-labels";
import type { BookingItem } from "@/lib/services/booking-service";
import {
  Btn,
  Callout,
  Field,
  FormLine,
  Input,
  KeyValue,
  Skeleton,
  Textarea,
} from "@/components/next/ui";
import { applyReceiptBillingWindow, previewReceiptTotalCents } from "./helpers";

const REQUIRED_MARK = (
  <span aria-hidden="true" style={{ color: "var(--nx-danger)" }}>
    {" *"}
  </span>
);

export interface ReceiptSubmitParams {
  billingCheckInAt: string;
  billingCheckOutAt: string;
  notes?: string;
}

type ReceiptDraft = NonNullable<ReturnType<typeof useServiceReceiptDraft>["data"]>;

/**
 * Body of the check-out dialog. Mounted only while the dialog is open, so the
 * notes start empty on every open, as on the classic screen.
 */
function ReceiptForm({
  booking,
  enabled,
  submitting,
  onSubmit,
  onCancel,
}: {
  booking: BookingItem;
  enabled: boolean;
  submitting: boolean;
  onSubmit: (params: ReceiptSubmitParams) => void;
  onCancel: () => void;
}) {
  const welperDetail = useWelperBookingDetailLabels();
  const customerDetail = useCustomerBookingDetailLabels();
  const [notes, setNotes] = useState("");
  const { data: receiptDraft, isLoading: receiptDraftLoading } = useServiceReceiptDraft(
    booking.id,
    { enabled },
  );

  if (receiptDraftLoading) return <Skeleton height={120} />;
  if (receiptDraft?.confirmedReceipt) {
    return <p style={{ margin: 0 }}>{customerDetail.receiptAlreadyConfirmed}</p>;
  }
  if (!receiptDraft) {
    return (
      <Callout tone="red" role="alert">
        {welperDetail.receiptDraftLoadFailed}
      </Callout>
    );
  }
  return (
    <ReceiptFields
      // A fresh draft re-seeds the billing window, as the classic screen does.
      key={`${receiptDraft.suggestedBillingCheckInAt}|${receiptDraft.suggestedBillingCheckOutAt}`}
      booking={booking}
      receiptDraft={receiptDraft}
      notes={notes}
      onNotesChange={setNotes}
      submitting={submitting}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

function ReceiptFields({
  booking,
  receiptDraft,
  notes,
  onNotesChange,
  submitting,
  onSubmit,
  onCancel,
}: {
  booking: BookingItem;
  receiptDraft: ReceiptDraft;
  notes: string;
  onNotesChange: (value: string) => void;
  submitting: boolean;
  onSubmit: (params: ReceiptSubmitParams) => void;
  onCancel: () => void;
}) {
  const welperDetail = useWelperBookingDetailLabels();
  const commonLabels = useDashboardCommonLabels();
  const tPromo = useTranslations("dashboard.promo");
  const [initialWindow] = useState(() =>
    applyReceiptBillingWindow(
      new Date(receiptDraft.suggestedBillingCheckInAt),
      new Date(receiptDraft.suggestedBillingCheckOutAt),
    ),
  );
  const [billingInLocal, setBillingInLocal] = useState(initialWindow.checkInLocal);
  const [billingOutLocal, setBillingOutLocal] = useState(initialWindow.checkOutLocal);

  const promoReceiptPricing = usePromoReceiptPricing(
    booking.id,
    billingInLocal,
    billingOutLocal,
    !!booking.promo,
  );

  const receiptPreviewCents = useMemo(() => {
    if (booking.promo) return promoReceiptPricing.data?.computedTotalCents ?? 0;
    return previewReceiptTotalCents(billingInLocal, billingOutLocal, receiptDraft.hourlyRate);
  }, [receiptDraft, billingInLocal, billingOutLocal, booking.promo, promoReceiptPricing.data]);

  const receiptBillingDurationOk = useMemo(() => {
    if (!billingInLocal || !billingOutLocal) return false;
    const checkIn = new Date(billingInLocal);
    const checkOut = new Date(billingOutLocal);
    if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime())) return false;
    return receiptBillingDurationMinutes(checkIn, checkOut) >= MIN_BOOKING_DURATION_MINUTES;
  }, [billingInLocal, billingOutLocal]);

  const handleBillingInChange = useCallback(
    (raw: string) => {
      if (!raw) {
        setBillingInLocal("");
        return;
      }
      const checkIn = new Date(raw);
      if (Number.isNaN(checkIn.getTime())) return;
      const checkOut = billingOutLocal
        ? new Date(billingOutLocal)
        : new Date(checkIn.getTime() + MIN_BOOKING_DURATION_MINUTES * 60 * 1000);
      const { checkInLocal, checkOutLocal } = applyReceiptBillingWindow(checkIn, checkOut);
      setBillingInLocal(checkInLocal);
      setBillingOutLocal(checkOutLocal);
    },
    [billingOutLocal],
  );

  const handleBillingOutChange = useCallback(
    (raw: string) => {
      if (!raw) {
        setBillingOutLocal("");
        return;
      }
      const checkOut = new Date(raw);
      if (Number.isNaN(checkOut.getTime())) return;
      const checkIn = billingInLocal
        ? new Date(billingInLocal)
        : new Date(checkOut.getTime() - MIN_BOOKING_DURATION_MINUTES * 60 * 1000);
      const { checkInLocal, checkOutLocal } = applyReceiptBillingWindow(checkIn, checkOut);
      setBillingInLocal(checkInLocal);
      setBillingOutLocal(checkOutLocal);
    },
    [billingInLocal],
  );

  const submitDisabled =
    submitting ||
    receiptPreviewCents <= 0 ||
    !billingInLocal ||
    !billingOutLocal ||
    !receiptBillingDurationOk ||
    (!!booking.promo && !promoReceiptPricing.data);

  const submit = () => {
    if (submitDisabled) return;
    const snapped = snapReceiptBillingWindow(new Date(billingInLocal), new Date(billingOutLocal));
    onSubmit({
      billingCheckInAt: snapped.checkIn.toISOString(),
      billingCheckOutAt: snapped.checkOut.toISOString(),
      notes: notes.trim() || undefined,
    });
  };

  return (
    <form
      className="nx-col nx-gap-4"
      // Charging is only ever triggered by the confirm button, never by Enter.
      onSubmit={(event) => event.preventDefault()}
    >
      <FormLine>
        <Field label={<>{welperDetail.receiptDialog.billingIn}{REQUIRED_MARK}</>} htmlFor="receipt-billing-in">
          {({ id }) => (
            <Input
              id={id}
              type="datetime-local"
              step={RECEIPT_BILLING_STEP_MINUTES * 60}
              value={billingInLocal}
              onChange={(event) => handleBillingInChange(event.target.value)}
              required
            />
          )}
        </Field>
        <Field label={<>{welperDetail.receiptDialog.billingOut}{REQUIRED_MARK}</>} htmlFor="receipt-billing-out">
          {({ id }) => (
            <Input
              id={id}
              type="datetime-local"
              step={RECEIPT_BILLING_STEP_MINUTES * 60}
              value={billingOutLocal}
              onChange={(event) => handleBillingOutChange(event.target.value)}
              required
            />
          )}
        </Field>
      </FormLine>
      <FormLine>
        <Field label={welperDetail.receiptDialog.notes} htmlFor="receipt-notes">
          {({ id }) => (
            <Textarea id={id} value={notes} onChange={(event) => onNotesChange(event.target.value)} rows={3} />
          )}
        </Field>
      </FormLine>
      {booking.promo && !promoReceiptPricing.data ? (
        <Callout
          tone={promoReceiptPricing.error ? "red" : "gray"}
          role={promoReceiptPricing.error ? "alert" : "status"}
          action={
            promoReceiptPricing.error ? (
              <Btn variant="secondary" size="sm" onClick={() => void promoReceiptPricing.retry()}>
                {tPromo("retry")}
              </Btn>
            ) : undefined
          }
        >
          {tPromo(promoReceiptPricing.error ? "previewFailed" : "previewLoading")}
        </Callout>
      ) : null}
      {promoReceiptPricing.data ? (
        <div className="nx-col nx-gap-2">
          <KeyValue
            label={tPromo("originalSubtotal")}
            value={welperDetail.formatCurrency(
              (promoReceiptPricing.data.originalSubtotalCents ?? 0) / 100,
            )}
          />
          <KeyValue
            label={tPromo("discount")}
            value={`−${welperDetail.formatCurrency((promoReceiptPricing.data.discountCents ?? 0) / 100)}`}
          />
        </div>
      ) : null}
      {receiptDraft.authorizedHoldCents != null ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {welperDetail.receiptOriginalHold(
            welperDetail.formatCurrency(receiptDraft.authorizedHoldCents / 100),
          )}{" "}
          {welperDetail.receiptExtraChargeHint}
        </p>
      ) : null}
      <p className="nx-kv-big" style={{ margin: 0 }} aria-live="polite">
        {welperDetail.receiptTotal(welperDetail.formatCurrency(receiptPreviewCents / 100))}
      </p>
      <div className="nx-row nx-gap-2" style={{ justifyContent: "flex-end" }}>
        <Btn variant="secondary" onClick={onCancel}>
          {commonLabels.cancel}
        </Btn>
        <Btn onClick={submit} disabled={submitDisabled} aria-busy={submitting || undefined}>
          {submitting ? welperDetail.receiptDialog.submitting : welperDetail.receiptDialog.submit}
        </Btn>
      </div>
    </form>
  );
}

/** Welper check-out: confirm the billed time and send the service receipt. */
export function ReceiptDialog({
  open,
  onClose,
  booking,
  enabled,
  submitting,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  booking: BookingItem;
  /** Same gate as classic: welper and the booking allows check-out. */
  enabled: boolean;
  submitting: boolean;
  onSubmit: (params: ReceiptSubmitParams) => void;
}) {
  const welperDetail = useWelperBookingDetailLabels();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={welperDetail.receiptDialog.title}
      description={
        <>
          <JobContext booking={booking} welper />
          {welperDetail.receiptDialog.description}
        </>
      }
      busy={submitting}
    >
      {open ? (
        <ReceiptForm
          booking={booking}
          enabled={enabled}
          submitting={submitting}
          onSubmit={onSubmit}
          onCancel={onClose}
        />
      ) : null}
    </Dialog>
  );
}
