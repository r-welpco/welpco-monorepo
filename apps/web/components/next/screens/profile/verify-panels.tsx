"use client";

/**
 * Payout, background check and guardian approval, in the v2 design. Same
 * calls and return handling as the classic panels.
 */

import { errorText } from "@/lib/api/error-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PAYOUT_TONE, payoutState } from "../earnings/helpers";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Users, Wallet } from "lucide-react";

import {
  Btn,
  Callout,
  Field,
  FormLine,
  Input,
  LinkBtn,
  Skeleton,
} from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import {
  invalidateSetupChecklists,
  useBackgroundCheckStatus,
  useConfirmBackgroundCheckReturn,
  useCreateBackgroundCheckCheckout,
  useCreateStripeConnectLink,
  useResendBackgroundCheckInviteEmail,
  useSignupState,
  useStripeConnectStatus,
  useSyncStripeConnect,
} from "@/lib/hooks/use-signup";
import {
  useGuardianConsentStatus,
  useResendGuardianReviewEmail,
  useSubmitGuardianRequest,
} from "@/lib/hooks/use-guardian-consent";
import {
  useWelperBackgroundCheckStepLabels,
  useWelperPayoutStepLabels,
} from "@/lib/i18n/use-auth-labels";

import { Facts, Panel, Steps, type PanelStatus } from "@/components/next/ui/panel";

import "../setup/setup.css";

function useRefreshSetup() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void invalidateSetupChecklists(queryClient);
    void queryClient.invalidateQueries({ queryKey: ["signup", "state"] });
  }, [queryClient]);
}

function PanelSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="nx-col nx-gap-3">
      <Skeleton width="60%" height={20} />
      <Skeleton height={16} />
      <Skeleton width={220} height={48} />
    </div>
  );
}

/* ---------- payout ---------- */

export function PayoutPanel() {
  const locale = useLocale();
  const stripeLocale: "en" | "fr" = locale === "fr" ? "fr" : "en";
  const connectReturn = useSearchParams().get("connect");
  const t = useTranslations("next.profile.panels.payout");
  const tc = useTranslations("next.shell.common");
  const earnings = useTranslations("next.earnings");
  const tAuth = useTranslations("auth.common");
  const labels = useWelperPayoutStepLabels();
  const refreshSetup = useRefreshSetup();

  const { data: state } = useSignupState();
  const status = useStripeConnectStatus(true);
  const createLink = useCreateStripeConnectLink();
  const { mutateAsync: syncAccount } = useSyncStripeConnect();
  const { refetch } = status;
  const [syncResult, setSyncResult] = useState<{ error: string | null } | null>(null);
  const syncedRef = useRef(false);
  const fallbackError = tAuth("somethingWentWrong");

  // The setup list on Home reads the same status, so refresh both on open.
  useEffect(() => {
    void refetch().finally(refreshSetup);
  }, [refetch, refreshSetup]);

  // Stripe sends the Welper back with `?connect=return|refresh`: sync once.
  // `runSync` is the same call, kept for the retry button.
  const isReturn = connectReturn === "return" || connectReturn === "refresh";
  const runSync = useCallback(async () => {
    try {
      await syncAccount();
      await refetch();
      refreshSetup();
      setSyncResult({ error: null });
    } catch (err) {
      setSyncResult({ error: errorText(err, fallbackError) });
    }
  }, [syncAccount, refetch, refreshSetup, fallbackError]);
  useEffect(() => {
    if (!isReturn || syncedRef.current) return;
    syncedRef.current = true;
    void (async () => {
      try {
        await syncAccount();
        await refetch();
        refreshSetup();
        setSyncResult({ error: null });
      } catch (err) {
        setSyncResult({ error: errorText(err, fallbackError) });
      }
    })();
  }, [isReturn, syncAccount, refetch, refreshSetup, fallbackError]);

  const syncing = isReturn && syncResult === null;
  const syncError = syncResult?.error ?? null;
  const filled = state?.filledData?.welperPayout as { stripeOnboardingCompleted?: boolean } | undefined;
  const connected =
    status.data?.onboardingComplete === true || filled?.stripeOnboardingCompleted === true;
  const loading = status.isLoading && !connected;
  const failure = status.error ?? createLink.error;
  const error = syncError ?? (failure ? errorText(failure, fallbackError) : null);

  const displayState = status.data && !status.isError ? payoutState(status.data) : null;
  const pill: PanelStatus | null = displayState
    ? { tone: PAYOUT_TONE[displayState], label: earnings(`account.${displayState}.label`) }
    : null;
  const lead = displayState ? earnings(`account.${displayState}.message`)
    : status.isLoading ? tc("loading") : earnings("how.unavailable");

  return (
    <Panel Icon={Wallet} title={t("title")} lead={lead} status={pill}>
      {error ? (
        <Callout
          tone="red"
          role="alert"
          action={
            syncError ? (
              <Btn
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSyncResult(null);
                  void runSync();
                }}
              >
                {tc("retry")}
              </Btn>
            ) : undefined
          }
        >
          {error}
        </Callout>
      ) : null}

      {loading ? (
        <PanelSkeleton label={tc("loading")} />
      ) : connected ? (
        <>
          <div className="nx-panel-actions">
            <LinkBtn href="/dashboard/earnings" variant="secondary">
              {t("seeEarnings")}
            </LinkBtn>
          </div>
        </>
      ) : (
        <>
          <Facts items={[t("fact1"), t("fact2"), t("fact3")]} />
          <div className="nx-panel-actions">
            <Btn
              disabled={createLink.isPending || syncing}
              loading={createLink.isPending || syncing}
              onClick={() => {
                void createLink.mutateAsync(stripeLocale).then(({ url }) => {
                  window.location.href = url;
                });
              }}
            >
              {labels.connectCta}
            </Btn>
          </div>
          <details className="nx-panel-details">
            <summary>{t("guideTitle")}</summary>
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
          </details>
        </>
      )}
    </Panel>
  );
}

/* ---------- background check ---------- */

function formatCad(cents: number): string {
  // Same formatting as the sign-up step, so the amount reads identically.
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);
}

interface FilledBackgroundCheck {
  listPriceCents?: number;
  promoPriceCents?: number;
  promoEnabled?: boolean;
  skipped?: boolean;
  paid?: boolean;
}

const DEFAULT_PRICE_CENTS = 1999;

export function BackgroundCheckPanel() {
  const locale = useLocale();
  const stripeLocale: "en" | "fr" = locale === "fr" ? "fr" : "en";
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const pendingReturn = searchParams.get("payment") === "success" && Boolean(sessionId);
  const t = useTranslations("next.profile.panels.backgroundCheck");
  const tSetup = useTranslations("dashboard.setup.backgroundCheck");
  const tc = useTranslations("next.shell.common");
  const tAuth = useTranslations("auth.common");
  const labels = useWelperBackgroundCheckStepLabels();
  const refreshSetup = useRefreshSetup();

  const { data: state } = useSignupState();
  const status = useBackgroundCheckStatus(true);
  const checkout = useCreateBackgroundCheckCheckout();
  const { mutateAsync: confirmReturn } = useConfirmBackgroundCheckReturn();
  const resend = useResendBackgroundCheckInviteEmail();
  const { refetch } = status;
  const [resent, setResent] = useState(false);
  const [returnResult, setReturnResult] = useState<{ sessionId: string; error: string | null } | null>(
    null,
  );
  const confirmedRef = useRef<string | null>(null);
  const fallbackError = tAuth("somethingWentWrong");

  // One confirmation per Checkout session; a failure shows a retry button.
  const runConfirm = useCallback(
    async (id: string) => {
      try {
        await confirmReturn(id);
        await refetch();
        refreshSetup();
        setReturnResult({ sessionId: id, error: null });
      } catch (err) {
        setReturnResult({ sessionId: id, error: errorText(err, fallbackError) });
      }
    },
    [confirmReturn, refetch, refreshSetup, fallbackError],
  );
  useEffect(() => {
    if (!pendingReturn || !sessionId) return;
    if (confirmedRef.current === sessionId) return;
    confirmedRef.current = sessionId;
    void (async () => {
      try {
        await confirmReturn(sessionId);
        await refetch();
        refreshSetup();
        setReturnResult({ sessionId, error: null });
      } catch (err) {
        setReturnResult({ sessionId, error: errorText(err, fallbackError) });
      }
    })();
  }, [pendingReturn, sessionId, confirmReturn, refetch, refreshSetup, fallbackError]);

  const settled = returnResult?.sessionId === sessionId;
  const confirming = pendingReturn && !settled;
  const returnError = settled ? (returnResult?.error ?? null) : null;

  const bg = status.data;
  const filled = state?.filledData?.welperBackgroundCheck as FilledBackgroundCheck | undefined;
  const listPrice = bg?.pricing.listPriceCents ?? filled?.listPriceCents ?? DEFAULT_PRICE_CENTS;
  const promoPrice = bg?.pricing.promoPriceCents ?? filled?.promoPriceCents ?? DEFAULT_PRICE_CENTS;
  const promo = bg?.pricing.promoEnabled ?? filled?.promoEnabled ?? true;
  const charge = promo ? promoPrice : listPrice;
  const paid = bg?.paymentStatus === "paid" || filled?.paid === true;
  const approved = bg?.backgroundCheckStatus?.toLowerCase() === "passed";
  const busy = checkout.isPending || confirming || resend.isPending;
  const failure = status.error ?? checkout.error ?? resend.error;
  const error = returnError ?? (failure ? errorText(failure, fallbackError) : null);

  const pill: PanelStatus = approved
    ? { tone: "green", label: t("verified") }
    : paid
      ? { tone: "amber", label: t("inReview") }
      : { tone: "gray", label: t("optional") };

  return (
    <Panel Icon={ShieldCheck} title={t("title")} lead={t("lead")} status={pill}>
      {error ? (
        <Callout
          tone="red"
          role="alert"
          action={
            (returnError && sessionId) || status.isError ? (
              <Btn
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!returnError || !sessionId) return void refetch();
                  setReturnResult(null);
                  void runConfirm(sessionId);
                }}
              >
                {tc("retry")}
              </Btn>
            ) : undefined
          }
        >
          {error}
        </Callout>
      ) : null}

      {filled?.skipped ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {labels.under18Description}
        </p>
      ) : approved ? (
        <Facts items={[tSetup("adminApproved"), t("approvedFact")]} />
      ) : paid ? (
        <>
          <Steps
            items={[
              { title: t("stepPaid"), state: "done" },
              {
                title: t("stepForm"),
                detail: labels.certnEmailInvite,
                state: "current",
                action: (
                  <div className="nx-panel-actions">
                    <Btn
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      loading={resend.isPending}
                      onClick={() => {
                        setResent(false);
                        void resend.mutateAsync().then(() => setResent(true));
                      }}
                    >
                      {resend.isPending ? labels.resendInviteEmailSending : labels.resendInviteEmail}
                    </Btn>
                    <span className="nx-panel-inline-note" role="status">
                      {resent ? labels.resendInviteEmailSent : null}
                    </span>
                  </div>
                ),
              },
              { title: t("stepReview"), detail: t("stepReviewDetail"), state: "todo" },
            ]}
          />
          {bg?.failureReason === "missing_profile" ? (
            <Callout tone="red" role="alert">
              {labels.failureMissingProfile}
            </Callout>
          ) : null}
        </>
      ) : (
        <>
          <Facts items={[t("fact1"), t("fact2"), t("fact3")]} />
          {/* No price or Pay button until we know the check isn't paid or approved already. */}
          {status.isPending ? (
            <div role="status" aria-label={tc("loading")} className="nx-panel-buy">
              <Skeleton width={200} height={36} />
              <Skeleton width={180} height={48} />
            </div>
          ) : bg ? (
          <div className="nx-panel-buy">
              <p className="nx-setup-price" style={{ margin: 0 }}>
                {promo ? <s className="nx-setup-price-list">{formatCad(listPrice)}</s> : null}
                <span className="nx-setup-price-now">{formatCad(charge)}</span>
                <span className="nx-muted">{labels.pricePlusTax}</span>
                {promo ? <span className="nx-setup-promo">{labels.limitedTimeRate}</span> : null}
              </p>
            <Btn
              disabled={busy}
              loading={checkout.isPending || confirming}
              onClick={() => {
                void checkout.mutateAsync(stripeLocale).then(({ url }) => {
                  window.location.href = url;
                });
              }}
            >
              {t("pay", { amount: formatCad(charge) })}
            </Btn>
          </div>
          ) : null}
          <p className="nx-small" style={{ margin: 0 }}>
            {t("payNote")}
          </p>
        </>
      )}
    </Panel>
  );
}

/* ---------- guardian approval ---------- */

type Relationship = "Parent" | "Legal Guardian";

export function GuardianPanel() {
  const t = useTranslations("dashboard.setup.guardian");
  const tp = useTranslations("next.profile.panels.guardian");
  const tc = useTranslations("next.shell.common");
  const tAuth = useTranslations("auth.common");
  const refreshSetup = useRefreshSetup();
  const { data: status, isLoading } = useGuardianConsentStatus();
  const submit = useSubmitGuardianRequest();
  const resend = useResendGuardianReviewEmail();

  const [draft, setDraft] = useState<{
    fullName: string;
    email: string;
    phone: string;
    relationship: Relationship;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [resendNote, setResendNote] = useState<string | null>(null);

  // The saved guardian fills the form until the Welper types.
  const values = draft ?? {
    fullName: status?.guardianFullName ?? "",
    email: status?.guardianEmail ?? "",
    phone: status?.guardianPhone ?? "",
    relationship: (status?.relationshipType as Relationship | undefined) ?? "Parent",
  };
  const set = (patch: Partial<typeof values>) => setDraft({ ...values, ...patch });

  const state = status?.status;
  const approved = state === "approved";
  const pending = state === "pending";
  const showForm = !approved && !pending;

  const pill: PanelStatus | null =
    isLoading && !status
      ? null
      : status && !status.required
        ? { tone: "gray", label: tp("notNeeded") }
        : approved
          ? { tone: "green", label: tp("approved") }
          : pending
            ? { tone: "amber", label: tp("waiting") }
            : { tone: "amber", label: tp("todo") };

  const relationshipLabel = (value: string | null | undefined) =>
    value === "Parent"
      ? t("relationshipParent")
      : value === "Legal Guardian"
        ? t("relationshipLegalGuardian")
        : (value ?? "");

  return (
    <Panel Icon={Users} title={tp("title")} lead={t("pageSubtitle")} status={pill}>
      {isLoading && !status ? (
        <PanelSkeleton label={tc("loading")} />
      ) : status && !status.required ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("notRequired")}
        </p>
      ) : (
        <>
          {approved ? (
            <Callout tone="green" role="status" title={t("statusApprovedTitle")}>
              {t("statusApprovedDescription")}
            </Callout>
          ) : null}

          {pending && status ? (
            <Callout
              tone="amber"
              role="status"
              title={t("statusPendingTitle")}
              action={
                <Btn
                  variant="secondary"
                  size="sm"
                  disabled={resend.isPending}
                  loading={resend.isPending}
                  onClick={() => {
                    setResendNote(null);
                    setSubmitError(null);
                    void resend.mutateAsync().then(
                      () => {
                        setResendNote(t("resendSent"));
                        refreshSetup();
                      },
                      (err: unknown) =>
                        setSubmitError(
                          errorText(err, tAuth("somethingWentWrong")),
                        ),
                    );
                  }}
                >
                  {resend.isPending ? t("resending") : t("resend")}
                </Btn>
              }
            >
              {t("statusPendingDescription", { email: status.guardianEmail ?? values.email })}
            </Callout>
          ) : null}
          <span className="nx-panel-inline-note" role="status">
            {resendNote}
          </span>

          {state === "expired" ? (
            <Callout tone="amber" role="status" title={t("statusExpiredTitle")}>
              {t("statusExpiredDescription")}
            </Callout>
          ) : null}
          {state === "declined" && status ? (
            <Callout tone="amber" role="status" title={t("statusDeclinedTitle")}>
              {t("statusDeclinedDescription", {
                guardianName: status.guardianFullName ?? t("summaryGuardian"),
              })}
            </Callout>
          ) : null}

          {submitError ? (
            <Callout tone="red" role="alert">
              {submitError}
            </Callout>
          ) : null}

          {showForm ? (
            <form
              className="nx-col nx-gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                setSubmitError(null);
                void submit
                  .mutateAsync({
                    guardianFullName: values.fullName.trim(),
                    guardianEmail: values.email.trim(),
                    guardianPhone: values.phone.trim(),
                    relationshipType: values.relationship,
                  })
                  .then(() => {
                    setDraft(null);
                    refreshSetup();
                  })
                  .catch((err: unknown) =>
                    setSubmitError(errorText(err, tAuth("somethingWentWrong"))),
                  );
              }}
            >
              <FormLine>
                <Field label={t("fullName")}>
                  {(ids) => (
                    <Input
                      id={ids.id}
                      value={values.fullName}
                      onChange={(event) => set({ fullName: event.target.value })}
                      placeholder={t("fullNamePlaceholder")}
                      autoComplete="off"
                      required
                      disabled={submit.isPending}
                    />
                  )}
                </Field>
                <Field label={t("relationship")}>
                  {(ids) => (
                    <Select
                      id={ids.id}
                      value={values.relationship}
                      onChange={(next) => set({ relationship: next as Relationship })}
                      disabled={submit.isPending}
                    >
                      <option value="Parent">{t("relationshipParent")}</option>
                      <option value="Legal Guardian">{t("relationshipLegalGuardian")}</option>
                    </Select>
                  )}
                </Field>
              </FormLine>
              <FormLine>
                <Field label={t("email")}>
                  {(ids) => (
                    <Input
                      id={ids.id}
                      type="email"
                      inputMode="email"
                      value={values.email}
                      onChange={(event) => set({ email: event.target.value })}
                      placeholder={t("emailPlaceholder")}
                      autoComplete="off"
                      required
                      disabled={submit.isPending}
                    />
                  )}
                </Field>
                <Field label={t("phone")}>
                  {(ids) => (
                    <Input
                      id={ids.id}
                      type="tel"
                      inputMode="tel"
                      value={values.phone}
                      onChange={(event) => set({ phone: event.target.value })}
                      placeholder={t("phonePlaceholder")}
                      autoComplete="off"
                      required
                      disabled={submit.isPending}
                    />
                  )}
                </Field>
              </FormLine>
              <div className="nx-panel-actions">
                <Btn
                  type="submit"
                  loading={submit.isPending}
                  disabled={
                    submit.isPending ||
                    !values.fullName.trim() ||
                    !values.email.trim() ||
                    !values.phone.trim()
                  }
                >
                  {submit.isPending ? t("submitting") : t("submit")}
                </Btn>
              </div>
            </form>
          ) : status?.guardianFullName ? (
            <dl className="nx-panel-summary">
              <div>
                <dt>{t("summaryGuardian")}</dt>
                <dd>{status.guardianFullName}</dd>
              </div>
              <div>
                <dt>{t("summaryRelationship")}</dt>
                <dd>{relationshipLabel(status.relationshipType)}</dd>
              </div>
              <div>
                <dt>{t("summaryEmail")}</dt>
                <dd>{status.guardianEmail}</dd>
              </div>
              {status.guardianPhone ? (
                <div>
                  <dt>{t("summaryPhone")}</dt>
                  <dd>{status.guardianPhone}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </>
      )}
    </Panel>
  );
}
