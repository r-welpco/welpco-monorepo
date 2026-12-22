"use client";

import { errorText } from "@/lib/api/error-text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { StripeElementsOptions } from "@stripe/stripe-js";

import {
  stripePromise,
  useInvalidateAfterPaymentSave,
  usePaymentMethodWriteGuard,
  useStripeElementsLook,
  type CustomerPaymentMethodActionLabels,
} from "@/components/features/payments/add-payment-method-shared";
import { Btn, Callout, Skeleton } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { useCreateSetupIntent } from "@/lib/hooks/use-payments";
import { completeSetupIntent } from "@/lib/services/payment-service";

type CardFieldColours = {
  colorPrimary?: string;
  colorDanger?: string;
  colorText?: string;
  colorTextSecondary?: string;
  colorBackground?: string;
};

/** The v2 colours as they are on screen now (the dark set lives on the theme root). */
function readCardFieldColours(): CardFieldColours {
  if (typeof window === "undefined") return {};
  const root = document.querySelector(".radix-themes") ?? document.documentElement;
  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(name).trim() || undefined;
  return {
    colorPrimary: token("--nx-primary"),
    colorDanger: token("--nx-danger"),
    colorText: token("--nx-text"),
    colorTextSecondary: token("--nx-text-2"),
    colorBackground: token("--nx-surface"),
  };
}

/** Stripe's card fields in the v2 colours, radius and type size. */
function useCardFieldsLook(): Pick<StripeElementsOptions, "locale" | "appearance"> {
  const look = useStripeElementsLook();
  const theme = look.appearance?.theme;
  const [colours, setColours] = useState(readCardFieldColours);
  // Read again once a light/dark switch has reached the page.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setColours(readCardFieldColours()));
    return () => cancelAnimationFrame(frame);
  }, [theme]);
  return useMemo(
    () => ({
      locale: look.locale,
      appearance: {
        theme,
        variables: {
          ...colours,
          borderRadius: "12px",
          fontSizeBase: "16px",
          spacingUnit: "4px",
        },
      },
    }),
    [look.locale, theme, colours],
  );
}

function CardFields({
  labels,
  onSaved,
  onCancel,
}: {
  labels: CustomerPaymentMethodActionLabels;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError(null);
    const { error: stripeError, setupIntent } = await stripe.confirmSetup({
      elements,
      confirmParams: { return_url: window.location.href.split("?")[0]! },
      redirect: "if_required",
    });
    setBusy(false);
    if (stripeError) {
      setError(stripeError.message ?? labels.couldNotSaveCard);
      return;
    }
    if (setupIntent?.id) {
      try {
        await completeSetupIntent(setupIntent.id);
      } catch (syncError) {
        // The webhook may still record the card.
        console.warn("Could not sync setup intent to server:", syncError);
      }
    }
    onSaved();
  }

  return (
    <form onSubmit={submit} className="nx-card-form">
      <PaymentElement />
      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : null}
      <div className="nx-card-form-actions">
        {onCancel ? (
          <Btn variant="secondary" disabled={busy} onClick={onCancel}>
            {labels.cancel}
          </Btn>
        ) : null}
        <Btn type="submit" loading={busy} disabled={!stripe}>
          {labels.saveCard}
        </Btn>
      </div>
    </form>
  );
}

/**
 * Add a card: asks the server for a setup intent as soon as it mounts, then
 * shows Stripe's fields. Mount it only when the visitor asked to add a card.
 */
export function AddCardForm({
  labels,
  onSaved,
  onCancel,
}: {
  labels: CustomerPaymentMethodActionLabels;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const createIntent = useCreateSetupIntent();
  const look = useCardFieldsLook();
  const invalidate = useInvalidateAfterPaymentSave();
  const { bookable, guardWrites } = usePaymentMethodWriteGuard();
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { mutateAsync } = createIntent;

  const request = useCallback(async (): Promise<{ secret?: string; error?: string }> => {
    try {
      const result = await mutateAsync();
      return result.clientSecret
        ? { secret: result.clientSecret }
        : { error: labels.couldNotStartSetup };
    } catch (err) {
      // An unverified email opens the verification dialog instead.
      if (guardWrites(err)) return {};
      return {
        error: errorText(err, labels.couldNotStartSetup),
      };
    }
  }, [mutateAsync, guardWrites, labels.couldNotStartSetup]);

  // One setup intent per mount, also under React strict mode.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void (async () => {
      const result = await request();
      setClientSecret(result.secret ?? null);
      setFailed(result.error ?? null);
    })();
  }, [request]);

  async function retry() {
    setFailed(null);
    const result = await request();
    setClientSecret(result.secret ?? null);
    setFailed(result.error ?? null);
  }

  if (!stripePromise) {
    return <Callout tone="amber">{labels.stripeNotConfigured}</Callout>;
  }

  return (
    <>
      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={(next) => {
          bookable.setDialogOpen(next);
          if (!next && !clientSecret) onCancel?.();
        }}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />
      {failed ? (
        <Callout
          tone="red"
          role="alert"
          action={
            <Btn size="sm" variant="secondary" onClick={() => void retry()}>
              {labels.addPaymentMethod}
            </Btn>
          }
        >
          {failed}
        </Callout>
      ) : null}
      {clientSecret ? (
        <Elements stripe={stripePromise} options={{ clientSecret, ...look }}>
          <CardFields
            labels={labels}
            onCancel={onCancel}
            onSaved={() => {
              setClientSecret(null);
              invalidate();
              onSaved?.();
            }}
          />
        </Elements>
      ) : failed ? null : (
        <div role="status" aria-label={labels.preparing}>
          <Skeleton height={148} style={{ borderRadius: 12 }} />
        </div>
      )}
    </>
  );
}

/** Add a card without leaving the page (booking, checkout). */
export function AddCardDialog({
  open,
  onOpenChange,
  title,
  description,
  labels,
  onSaved,
  closeOnSaved = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  labels: CustomerPaymentMethodActionLabels;
  onSaved?: () => void;
  /** False when the caller closes the dialog itself in `onSaved`. */
  closeOnSaved?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
      {open ? (
        <AddCardForm
          labels={labels}
          onCancel={() => onOpenChange(false)}
          onSaved={() => {
            onSaved?.();
            if (closeOnSaved) onOpenChange(false);
          }}
        />
      ) : null}
    </Dialog>
  );
}
