"use client";

import { useState } from "react";
import { format } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import {
  BackLink,
  Btn,
  Callout,
  Card,
  Columns,
  ErrorState,
  LinkBtn,
  Page,
  PageHeader,
  Section,
  Skeleton,
} from "@/components/next/ui";
import { useDispute, useWithdrawDispute } from "@/lib/hooks/use-disputes";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useDisputeCategoryLabel } from "@/lib/i18n/dispute-labels";
import { useDisputeLabels } from "@/lib/i18n/use-dashboard-labels";
import { useUser } from "@/stores/authStore";
import { DisputeAnswer } from "./dispute-answer";
import { DisputeEvidence } from "./dispute-evidence";
import { DisputeStatusPill, disputeGroup } from "./dispute-status";
import "./disputes.css";

/** Only the person who filed it can withdraw, and only while it is still open. */
const WITHDRAWABLE_STATUSES = new Set(["open", "in-review"]);

export function DisputeDetailScreen({ disputeId }: { disputeId: string }) {
  const labels = useDisputeLabels();
  const d = labels.detail;
  const t = useTranslations("next.disputes");
  const tCommon = useTranslations("next.shell.common");
  const formatCategory = useDisputeCategoryLabel();
  const dateLocale = useDateFnsLocale();
  // File links last 15 minutes; reloading keeps them usable while the page stays open.
  const { data: dispute, isLoading, isError, error, refetch } = useDispute(disputeId, {
    refetchInterval: 10 * 60 * 1000,
  });
  const user = useUser();
  const withdrawMutation = useWithdrawDispute(disputeId);
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const isFiler = !!(dispute && user?.id && dispute.filerId === user.id);
  const canWithdraw = isFiler && !!dispute && WITHDRAWABLE_STATUSES.has(dispute.status);
  const group = dispute ? disputeGroup(dispute.status) : null;
  const isWithdrawn = group === "withdrawn";
  const isClosed = group === "closed";
  const locale = useLocale();

  // How the report ended, in plain words. Older BFFs send no outcome.
  const outcome = isClosed ? dispute?.outcome : undefined;
  let outcomeText: string | null = null;
  if (outcome) {
    const isPartial = outcome.resolutionType === "partial_refund";
    const isRefund = isPartial || outcome.resolutionType === "refund";
    if (!isRefund) {
      outcomeText = t("outcome.noRefund");
    } else if (outcome.refundStatus !== "succeeded") {
      outcomeText = t("outcome.refundPending");
    } else if (outcome.refundAmount != null) {
      outcomeText = t(isPartial ? "outcome.partialRefundAmount" : "outcome.fullRefundAmount", {
        amount: new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", {
          style: "currency",
          currency: "CAD",
        }).format(outcome.refundAmount),
      });
    } else {
      outcomeText = t(isPartial ? "outcome.partialRefund" : "outcome.fullRefund");
    }
  }

  return (
    <Page>
      <BackLink href="/dashboard/disputes">{d.backToReports}</BackLink>

      {dispute ? (
        <>
          <div className="nx-disputes-head">
            <div className="nx-disputes-status" aria-live="polite">
              <DisputeStatusPill status={dispute.status} />
            </div>
            <h1 className="nx-h1">{dispute.subject}</h1>
            <p className="nx-lead">
              {formatCategory(dispute.category)} &middot;{" "}
              {d.reportedAt(
                format(new Date(dispute.createdAt), "PPp", { locale: dateLocale }),
              )}
            </p>
          </div>

          {isWithdrawn ? <Callout tone="cream">{d.withdrawnCallout}</Callout> : null}
          {isClosed && !outcome ? <Callout tone="cream">{t("closedCallout")}</Callout> : null}
          {outcome && outcomeText ? (
            <Callout tone="cream">
              <strong className="nx-disputes-outcome">{t("outcome.title")}</strong> {outcomeText}{" "}
              {t("outcome.closedOn", {
                date: format(new Date(outcome.resolvedAt), "PP", { locale: dateLocale }),
              })}
            </Callout>
          ) : null}
          {withdrawError ? (
            <Callout tone="red" role="alert">
              {withdrawError}
            </Callout>
          ) : null}

          <Columns
            main={
              <>
                <Section title={d.whatHappened}>
                  {dispute.description ? (
                    <p className="nx-disputes-body">{dispute.description}</p>
                  ) : (
                    <p className="nx-muted" style={{ margin: 0 }}>
                      {d.noDescription}
                    </p>
                  )}
                </Section>
                {dispute.evidence && dispute.evidence.length > 0 ? (
                  <Section title={d.evidence}>
                    <DisputeEvidence evidence={dispute.evidence} />
                  </Section>
                ) : null}
                <DisputeAnswer dispute={dispute} userId={user?.id} onClosed={() => void refetch()} />
              </>
            }
            side={
              <>
                <Section title={d.whatHappensNext}>
                  {isWithdrawn || isClosed ? null : (
                    <p className="nx-muted" style={{ margin: 0 }}>
                      {d.whatHappensNextDescription}
                    </p>
                  )}
                  <LinkBtn
                    href={`/dashboard/messages/${dispute.bookingId}`}
                    variant="secondary"
                    block
                  >
                    {d.messageAboutBooking}
                  </LinkBtn>
                  <LinkBtn
                    href={`/dashboard/bookings/${dispute.bookingId}`}
                    variant="secondary"
                    block
                  >
                    {d.openTheBooking}
                  </LinkBtn>
                </Section>
                {canWithdraw ? (
                  <Btn
                    variant="danger"
                    disabled={withdrawMutation.isPending}
                    onClick={() => {
                      setWithdrawError(null);
                      setWithdrawConfirmOpen(true);
                    }}
                  >
                    {d.withdrawReport}
                  </Btn>
                ) : null}
              </>
            }
          />
        </>
      ) : isLoading ? (
        <Card className="nx-card-pad">
          <div role="status" aria-label={d.loadingAria} className="nx-col nx-gap-3">
            <Skeleton width="60%" height={32} />
            <Skeleton width="40%" height={20} />
            <Skeleton height={120} />
          </div>
        </Card>
      ) : isError ? (
        <>
          <PageHeader title={labels.title} />
          <ErrorState
            message={error instanceof Error && error.message ? error.message : d.loadFailed}
            retryLabel={tCommon("retry")}
            onRetry={() => void refetch()}
          />
        </>
      ) : (
        <>
          <PageHeader title={d.notFoundTitle} subtitle={d.notFoundDescription} />
          <LinkBtn
            href="/dashboard/disputes"
            variant="secondary"
            className="nx-disputes-start"
          >
            {d.viewAllReports}
          </LinkBtn>
        </>
      )}

      <ConfirmDialog
        open={withdrawConfirmOpen}
        onOpenChange={(open) => {
          if (!open && !withdrawMutation.isPending) setWithdrawConfirmOpen(false);
        }}
        title={d.withdrawConfirmTitle}
        description={d.withdrawConfirmDescription}
        confirmLabel={d.withdrawConfirmLabel}
        cancelLabel={d.withdrawCancelLabel}
        variant="danger"
        pending={withdrawMutation.isPending}
        onConfirm={() => {
          setWithdrawError(null);
          withdrawMutation.mutate(undefined, {
            onSuccess: () => setWithdrawConfirmOpen(false),
            onError: (err) => {
              setWithdrawError(err instanceof Error && err.message ? err.message : d.withdrawFailed);
              setWithdrawConfirmOpen(false);
            },
          });
        }}
      />
    </Page>
  );
}
