"use client";

import { errorText } from "@/lib/api/error-text";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PAYOUT_TONE, payoutState } from "../earnings/helpers";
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
  useCompleteWelperPayoutStep,
  useCreateStripeConnectLink,
  useSignupState,
  useStripeConnectStatus,
  useSyncStripeConnect,
} from "@/lib/hooks/use-signup";
import { useWelperPayoutStepLabels } from "@/lib/i18n/use-auth-labels";
import { useDashboardCommonLabels } from "@/lib/i18n/use-dashboard-labels";

import "./setup.css";

/**
 * Payout account: start Stripe Connect onboarding and confirm it on return.
 * Stripe sends the welper back here with `?connect=return` (finished) or
 * `?connect=refresh` (link expired); both trigger one status sync.
 */
export function PayoutSetupScreen() {
  const locale = useLocale();
  const localeForStripe: "en" | "fr" = locale === "fr" ? "fr" : "en";
  const searchParams = useSearchParams();
  const connectReturn = searchParams.get("connect");
  const t = useTranslations("dashboard.setup.payout");
  const tc = useTranslations("next.shell.common");
  const earnings = useTranslations("next.earnings");
  const labels = useWelperPayoutStepLabels();
  const { genericError } = useDashboardCommonLabels();

  const { data: state } = useSignupState();
  const stripeConnectStatus = useStripeConnectStatus(true);
  const createConnectLink = useCreateStripeConnectLink();
  const syncConnect = useSyncStripeConnect();
  const completeStep = useCompleteWelperPayoutStep();
  const [syncResult, setSyncResult] = useState<{ error: string | null } | null>(null);
  const syncedConnectReturnRef = useRef(false);

  // One sync per return. A failure is shown with a retry button instead of
  // retrying on its own, which would loop on every render. The outcome is
  // tracked here (not read from the mutation observer) so it survives the
  // effect re-run React does in development.
  const { mutateAsync: syncAccount } = syncConnect;
  const isConnectReturn = connectReturn === "return" || connectReturn === "refresh";
  useEffect(() => {
    if (!isConnectReturn) return;
    if (syncedConnectReturnRef.current) return;
    syncedConnectReturnRef.current = true;
    void (async () => {
      try {
        await syncAccount();
        setSyncResult({ error: null });
      } catch (err) {
        setSyncResult({ error: errorText(err, genericError) });
      }
    })();
  }, [isConnectReturn, syncAccount, genericError]);

  const syncing = isConnectReturn && syncResult === null;
  const syncError = syncResult?.error ?? null;

  const retrySync = () => {
    setSyncResult(null);
    void (async () => {
      try {
        await syncAccount();
        setSyncResult({ error: null });
      } catch (err) {
        setSyncResult({ error: errorText(err, genericError) });
      }
    })();
  };

  const connect = stripeConnectStatus.data;
  const displayState = connect && !stripeConnectStatus.isError ? payoutState(connect) : null;
  const filledPayout = state?.filledData?.welperPayout as
    | { stripeOnboardingCompleted?: boolean }
    | undefined;
  const onboardingComplete =
    connect?.onboardingComplete === true || filledPayout?.stripeOnboardingCompleted === true;

  const connectLoading = createConnectLink.isPending || syncing;
  const busy = connectLoading || completeStep.isPending;
  // First load only: avoids flashing the "connect" form at a connected welper.
  const statusLoading = stripeConnectStatus.isLoading && !onboardingComplete;

  const failure = stripeConnectStatus.error ?? createConnectLink.error ?? completeStep.error;
  const error = syncError ?? (failure ? errorText(failure, genericError) : null);

  return (
    <Page maxWidth={680}>
      <BackLink href="/dashboard">{tc("back")}</BackLink>
      <PageHeader title={t("pageTitle")} subtitle={onboardingComplete ? undefined : t("pageSubtitle")} />

      {error ? (
        <Callout
          tone="red"
          role="alert"
          action={
            syncError ? (
              <Btn variant="secondary" size="sm" onClick={retrySync}>
                {tc("retry")}
              </Btn>
            ) : undefined
          }
        >
          {error}
        </Callout>
      ) : null}

      {!statusLoading && (
        <Callout
          tone={displayState ? PAYOUT_TONE[displayState] : "gray"}
          role="status"
          title={displayState ? earnings(`account.${displayState}.label`) : undefined}
        >
          {displayState
            ? earnings(`account.${displayState}.message`)
            : stripeConnectStatus.isLoading ? tc("loading") : earnings("how.unavailable")}
        </Callout>
      )}

      {statusLoading ? (
        <Section>
          <div role="status" aria-label={tc("loading")} className="nx-col nx-gap-3">
            <Skeleton width="50%" height={22} />
            <Skeleton height={16} />
            <Skeleton width="80%" height={16} />
            <Skeleton width={220} height={48} />
          </div>
        </Section>
      ) : onboardingComplete ? (
        <>
          <div className="nx-setup-actions">
            <Btn
              disabled={busy}
              loading={completeStep.isPending}
              onClick={() => {
                void completeStep
                  .mutateAsync({ stripeOnboardingCompleted: true })
                  .then(() => {
                    // eslint-disable-next-line -- full reload, as in the classic screen: the server layout re-reads setup state
                    window.location.href = "/dashboard";
                  });
              }}
            >
              {labels.continue}
            </Btn>
          </div>
        </>
      ) : (
        <>
          <Section title={labels.title}>
            <p className="nx-muted" style={{ margin: 0 }}>
              {labels.description}
            </p>
          </Section>

          <Section title={labels.stripeSetupGuideTitle}>
            <p className="nx-muted" style={{ margin: 0 }}>
              {labels.stripeSetupGuideIntro}
            </p>
            <ol className="nx-setup-guide">
              <li>{labels.stripeSetupStepBusinessType}</li>
              <li>{labels.stripeSetupStepPersonalDetails}</li>
              <li>
                {labels.stripeSetupBusinessDetailsLead}
                <ul>
                  <li>{labels.stripeSetupBusinessIndustry}</li>
                  <li>{labels.stripeSetupBusinessWebsite}</li>
                  <li>{labels.stripeSetupBusinessProduct}</li>
                </ul>
              </li>
              <li>{labels.stripeSetupStepBankDetails}</li>
            </ol>
          </Section>

          <Section title={labels.connectTitle}>
            <p className="nx-muted" style={{ margin: 0 }}>
              {labels.connectDescription}
            </p>
            <div className="nx-setup-actions">
              <Btn
                disabled={busy}
                loading={connectLoading}
                onClick={() => {
                  void createConnectLink.mutateAsync(localeForStripe).then(({ url }) => {
                    window.location.href = url;
                  });
                }}
              >
                {labels.connectCta}
              </Btn>
            </div>
          </Section>
        </>
      )}
    </Page>
  );
}
