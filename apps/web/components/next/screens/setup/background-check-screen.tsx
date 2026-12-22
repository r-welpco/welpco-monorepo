"use client";

import { errorText } from "@/lib/api/error-text";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";

import {
  BackLink,
  Btn,
  Callout,
  Page,
  PageHeader,
  Section,
  Skeleton,
} from "@/components/next/ui";
import {
  useBackgroundCheckStatus,
  useCompleteWelperBackgroundCheckStep,
  useConfirmBackgroundCheckReturn,
  useCreateBackgroundCheckCheckout,
  useResendBackgroundCheckInviteEmail,
  useSignupState,
} from "@/lib/hooks/use-signup";
import { useWelperBackgroundCheckStepLabels } from "@/lib/i18n/use-auth-labels";

import "./setup.css";

/**
 * Background check: pay the fee on Stripe Checkout, then follow the Certn
 * invite sent by email. This URL is also the Stripe Checkout return URL
 * (`?payment=success&session_id=...`), which is confirmed once on arrival.
 */

function formatCad(cents: number): string {
  // Same formatting as the shared signup step, so the amount reads identically.
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
    cents / 100,
  );
}

interface FilledBackgroundCheck {
  listPriceCents?: number;
  promoPriceCents?: number;
  promoEnabled?: boolean;
  skipped?: boolean;
  paid?: boolean;
}

const DEFAULT_PRICE_CENTS = 1999;

export function BackgroundCheckSetupScreen() {
  const locale = useLocale();
  const localeForStripe: "en" | "fr" = locale === "fr" ? "fr" : "en";
  const searchParams = useSearchParams();
  const paymentReturn = searchParams.get("payment");
  const checkoutSessionId = searchParams.get("session_id");
  const pendingStripeReturn = paymentReturn === "success" && Boolean(checkoutSessionId);
  const t = useTranslations("dashboard.setup.backgroundCheck");
  const setup = useTranslations("next.setup");
  const tCommon = useTranslations("auth.common");
  const tc = useTranslations("next.shell.common");
  const labels = useWelperBackgroundCheckStepLabels();

  const { data: state } = useSignupState();
  const bgCheckStatus = useBackgroundCheckStatus(true);
  const createBgCheckout = useCreateBackgroundCheckCheckout();
  const confirmBgReturn = useConfirmBackgroundCheckReturn();
  const completeStep = useCompleteWelperBackgroundCheckStep();
  const resendInviteEmail = useResendBackgroundCheckInviteEmail();
  const [resendInviteEmailSent, setResendInviteEmailSent] = useState(false);
  const [returnResult, setReturnResult] = useState<{
    sessionId: string;
    error: string | null;
  } | null>(null);
  const confirmedStripeSessionRef = useRef<string | null>(null);

  // One confirmation per Checkout session. A failure is shown with a retry
  // button instead of retrying on its own, which would loop on every render.
  // The outcome is tracked here (not read from the mutation observer) so it
  // survives the effect re-run React does in development.
  const { mutateAsync: confirmReturn } = confirmBgReturn;
  const { refetch: refetchStatus } = bgCheckStatus;
  const fallbackError = tCommon("somethingWentWrong");
  useEffect(() => {
    if (!pendingStripeReturn || !checkoutSessionId) return;
    if (confirmedStripeSessionRef.current === checkoutSessionId) return;
    confirmedStripeSessionRef.current = checkoutSessionId;
    void (async () => {
      try {
        await confirmReturn(checkoutSessionId);
        await refetchStatus();
        setReturnResult({ sessionId: checkoutSessionId, error: null });
      } catch (err) {
        setReturnResult({
          sessionId: checkoutSessionId,
          error: errorText(err, fallbackError),
        });
      }
    })();
  }, [pendingStripeReturn, checkoutSessionId, confirmReturn, refetchStatus, fallbackError]);

  const returnSettled = returnResult?.sessionId === checkoutSessionId;
  const confirmingReturn = pendingStripeReturn && !returnSettled;
  const returnError = returnSettled ? (returnResult?.error ?? null) : null;

  const retryConfirmReturn = () => {
    if (!checkoutSessionId) return;
    setReturnResult(null);
    void (async () => {
      try {
        await confirmReturn(checkoutSessionId);
        await refetchStatus();
        setReturnResult({ sessionId: checkoutSessionId, error: null });
      } catch (err) {
        setReturnResult({
          sessionId: checkoutSessionId,
          error: errorText(err, fallbackError),
        });
      }
    })();
  };

  const bg = bgCheckStatus.data;
  const approved = bg?.backgroundCheckStatus?.toLowerCase() === "passed";
  const filledBg = state?.filledData?.welperBackgroundCheck as FilledBackgroundCheck | undefined;

  const listPriceCents = bg?.pricing.listPriceCents ?? filledBg?.listPriceCents ?? DEFAULT_PRICE_CENTS;
  const promoPriceCents =
    bg?.pricing.promoPriceCents ?? filledBg?.promoPriceCents ?? DEFAULT_PRICE_CENTS;
  const promoEnabled = bg?.pricing.promoEnabled ?? filledBg?.promoEnabled ?? true;
  const chargeCents = promoEnabled ? promoPriceCents : listPriceCents;

  const paid = bg?.paymentStatus === "paid" || filledBg?.paid === true;
  const signupStepComplete = bg?.signupStepComplete ?? false;
  const busy =
    createBgCheckout.isPending ||
    confirmingReturn ||
    completeStep.isPending ||
    resendInviteEmail.isPending;

  const failure =
    bgCheckStatus.error ?? createBgCheckout.error ?? completeStep.error ?? resendInviteEmail.error;
  const error = returnError ?? (failure ? errorText(failure, fallbackError) : null);

  const handleContinue = () => {
    void completeStep.mutateAsync().then(() => {
      // eslint-disable-next-line -- full reload, as in the classic screen: the server layout re-reads setup state
      window.location.href = "/dashboard";
    });
  };

  const handlePay = () => {
    void createBgCheckout.mutateAsync(localeForStripe).then(({ url }) => {
      window.location.href = url;
    });
  };

  const handleResend = () => {
    setResendInviteEmailSent(false);
    void resendInviteEmail.mutateAsync().then(() => {
      setResendInviteEmailSent(true);
    });
  };

  return (
    <Page maxWidth={680}>
      <BackLink href="/dashboard">{tc("back")}</BackLink>
      <PageHeader title={t("pageTitle")} subtitle={approved ? undefined : t("pageSubtitle")} />

      {error ? (
        <Callout
          tone="red"
          role="alert"
          action={
            returnError || bgCheckStatus.isError ? (
              <Btn
                variant="secondary"
                size="sm"
                onClick={returnError ? retryConfirmReturn : () => void refetchStatus()}
              >
                {tc("retry")}
              </Btn>
            ) : undefined
          }
        >
          {error}
        </Callout>
      ) : null}

      {approved && (
        <Callout tone="green" role="status" title={t("adminApproved")}>
          {setup("alreadyApproved")}
        </Callout>
      )}

      {filledBg?.skipped ? (
        <Section title={labels.title}>
          <p className="nx-muted" style={{ margin: 0 }}>
            {labels.under18Description}
          </p>
          <div className="nx-setup-actions">
            <Btn onClick={handleContinue} disabled={busy} loading={completeStep.isPending}>
              {labels.continue}
            </Btn>
          </div>
        </Section>
      ) : (
        <>
          {/* An approved check has nothing left to buy, and until the status arrives we can't tell. */}
          {!approved && (
          <Section title={labels.title}>
            <p className="nx-muted" style={{ margin: 0 }}>{labels.description}</p>
            {bgCheckStatus.isPending ? (
              <div role="status" aria-label={tc("loading")} className="nx-setup-actions">
                <Skeleton width={220} height={36} />
                <Skeleton width={180} height={48} />
              </div>
            ) : bg ? (
              <p className="nx-setup-price" style={{ margin: 0 }}>
                {promoEnabled ? (
                  <>
                    <s className="nx-setup-price-list">{formatCad(listPriceCents)}</s>
                    <span className="nx-setup-price-now">{formatCad(promoPriceCents)}</span>
                    <span className="nx-muted">{labels.pricePlusTax}</span>
                    <span className="nx-setup-promo">{labels.limitedTimeRate}</span>
                  </>
                ) : (
                  <>
                    <span className="nx-setup-price-now">{formatCad(listPriceCents)}</span>
                    <span className="nx-muted">{labels.pricePlusTax}</span>
                  </>
                )}
              </p>
            ) : null}
            {bg && !paid ? (
              <div className="nx-setup-actions">
                <Btn
                  onClick={handlePay}
                  disabled={busy}
                  loading={createBgCheckout.isPending || confirmingReturn}
                >
                  {busy
                    ? labels.saving
                    : labels.payAndContinue.replaceAll("{amount}", formatCad(chargeCents))}
                </Btn>
              </div>
            ) : null}
          </Section>
          )}

          {paid ? (
            <>
              {!approved && <>
              <Callout tone="green" role="status">
                {labels.paymentReceivedPrefix}
              </Callout>
              <Section>
                <p style={{ margin: 0 }}>{labels.certnEmailInvite}</p>
                <div className="nx-setup-actions">
                  <Btn
                    variant="secondary"
                    onClick={handleResend}
                    disabled={busy}
                    loading={resendInviteEmail.isPending}
                  >
                    {resendInviteEmail.isPending
                      ? labels.resendInviteEmailSending
                      : labels.resendInviteEmail}
                  </Btn>
                </div>
                <div role="status">
                  {resendInviteEmailSent ? (
                    <Callout tone="green">{labels.resendInviteEmailSent}</Callout>
                  ) : null}
                </div>
              </Section>
              {bg?.failureReason === "missing_profile" ? (
                <Callout tone="red" role="alert">
                  {labels.failureMissingProfile}
                </Callout>
              ) : null}
              </>}
              <div className="nx-setup-actions">
                <Btn
                  onClick={handleContinue}
                  disabled={busy || !signupStepComplete}
                  loading={completeStep.isPending}
                >
                  {labels.continue}
                </Btn>
              </div>
            </>
          ) : null}

          {!approved && <p className="nx-small" style={{ margin: 0 }}>{labels.footer}</p>}
        </>
      )}
    </Page>
  );
}
