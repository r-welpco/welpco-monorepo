"use client";

import { useTranslations } from "next-intl";
import type { BookingItem } from "@/lib/services/booking-service";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { Btn, Callout, LinkBtn, Section, cx } from "@/components/next/ui";
import { formatDateTime } from "./helpers";

/**
 * Customer payment card, in plain words. Same rules as the classic screen:
 * the card is normally checked automatically; the "confirm" button only shows
 * when that check is missing, failed, was cancelled or needs the bank's
 * confirmation. After the receipt, "Pay the rest" shows when the extra amount
 * needs the customer's confirmation.
 */
export function PaymentCard({
  booking,
  needsCustomerAuthorization,
  showAuthorizePayment,
  showReceiptBalancePayment,
  error,
  authorizing,
  onAuthorize,
  onPayBalance,
}: {
  booking: BookingItem;
  needsCustomerAuthorization: boolean;
  showAuthorizePayment: boolean;
  showReceiptBalancePayment: boolean;
  error: string | null;
  authorizing: boolean;
  onAuthorize: () => void;
  onPayBalance: () => void;
}) {
  const t = useTranslations("next.bookingDetail.payment");
  const dateLocale = useDateFnsLocale();
  const paymentPhase = booking.paymentPhase ?? "none";
  const actionNeeded = showAuthorizePayment || showReceiptBalancePayment;
  const cardProblem = paymentPhase === "canceled" || paymentPhase === "failed";
  const errorCallout = error ? (
    <Callout tone="red" role="alert">
      {error}
    </Callout>
  ) : null;

  return (
    <Section
      title={t("title")}
      className={cx(actionNeeded && "nx-booking-detail-action")}
      gap={12}
    >
      {needsCustomerAuthorization ? (
        showAuthorizePayment ? (
          <>
            <p className="nx-muted nx-booking-detail-p">
              {cardProblem
                ? t("couldNotConfirm")
                : paymentPhase === "requires_action"
                  ? t("bankNeeded")
                  : t("confirmNeeded")}
            </p>
            {errorCallout}
            <div className="nx-row nx-gap-2 nx-booking-detail-btns">
              <Btn onClick={onAuthorize} disabled={authorizing} aria-busy={authorizing || undefined}>
                {authorizing ? t("confirming") : cardProblem ? t("tryAgain") : t("confirmCard")}
              </Btn>
              {cardProblem ? (
                <LinkBtn href="/dashboard/settings?tab=payment" variant="secondary">
                  {t("updateCard")}
                </LinkBtn>
              ) : null}
            </div>
          </>
        ) : paymentPhase === "scheduled" ? (
          <p className="nx-muted nx-booking-detail-p">
            {booking.paymentAuthorizationDueAt
              ? t("scheduledOn", {
                  date: formatDateTime(booking.paymentAuthorizationDueAt, dateLocale),
                })
              : t("scheduled")}
            {booking.paymentAuthorizationDeadlineAt
              ? ` ${t("deadline", {
                  date: formatDateTime(booking.paymentAuthorizationDeadlineAt, dateLocale),
                })}`
              : null}
          </p>
        ) : paymentPhase === "authorized" ? (
          <p className="nx-muted nx-booking-detail-p">
            {t("confirmed")}
            {booking.captureEligibleAt
              ? ` ${t("chargedAfter", {
                  date: formatDateTime(booking.captureEligibleAt, dateLocale),
                })}`
              : null}
          </p>
        ) : paymentPhase === "captured" ? (
          <p className="nx-callout nx-callout-green nx-booking-detail-p">{t("paid")}</p>
        ) : cardProblem ? (
          <p className="nx-callout nx-callout-red nx-booking-detail-p">{t("failed")}</p>
        ) : null
      ) : null}

      {showReceiptBalancePayment ? (
        <>
          <p className="nx-muted nx-booking-detail-p">{t("balance")}</p>
          {errorCallout}
          <Btn
            className="nx-booking-detail-start"
            onClick={onPayBalance}
            disabled={!booking.paymentClientSecret}
          >
            {t("payRest")}
          </Btn>
        </>
      ) : null}
    </Section>
  );
}
