"use client";

import type { BookingItem } from "@/lib/services/booking-service";
import { useCustomerBookingDetailLabels } from "@/lib/i18n/use-dashboard-labels";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { Btn, Callout, Section, cx } from "@/components/next/ui";
import { formatDateTime } from "./helpers";

/**
 * Customer payment card. Same rules as the classic screen: the card hold is
 * normally placed automatically; "Authorize payment" only shows when that
 * hold is missing, failed, cancelled or needs 3-D Secure. After the receipt,
 * "Pay balance" shows when the extra amount needs the customer's confirmation.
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
  const { payment } = useCustomerBookingDetailLabels();
  const dateLocale = useDateFnsLocale();
  const paymentPhase = booking.paymentPhase ?? "none";
  const actionNeeded = showAuthorizePayment || showReceiptBalancePayment;
  const errorCallout = error ? (
    <Callout tone="red" role="alert">
      {error}
    </Callout>
  ) : null;

  return (
    <Section
      title={payment.sectionTitle}
      className={cx(actionNeeded && "nx-booking-detail-action")}
      gap={12}
    >
      {needsCustomerAuthorization ? (
        <div className="nx-col nx-gap-3">
          <h3 className="nx-h3">{payment.cardOnFile}</h3>
          {showAuthorizePayment ? (
            <>
              <p className="nx-muted nx-booking-detail-p">
                {paymentPhase === "canceled"
                  ? booking.paymentAuthorizationFailureCode === "authorization_expired"
                    ? payment.expiredHint
                    : payment.canceledHint
                  : paymentPhase === "failed"
                    ? payment.failedHint
                    : paymentPhase === "requires_action"
                      ? payment.authenticationHint
                      : payment.authorizeHint}
              </p>
              {errorCallout}
              <Btn
                className="nx-booking-detail-start"
                onClick={onAuthorize}
                disabled={authorizing}
                aria-busy={authorizing || undefined}
              >
                {authorizing ? payment.authorizing : payment.authorize}
              </Btn>
            </>
          ) : paymentPhase === "scheduled" ? (
            <p className="nx-muted nx-booking-detail-p">
              {payment.scheduledHint}
              {booking.paymentAuthorizationDueAt
                ? ` ${formatDateTime(booking.paymentAuthorizationDueAt, dateLocale)}.`
                : null}
              {booking.paymentAuthorizationDeadlineAt
                ? payment.deadlineHint(
                    formatDateTime(booking.paymentAuthorizationDeadlineAt, dateLocale),
                  )
                : null}
            </p>
          ) : paymentPhase === "authorized" ? (
            <p className="nx-muted nx-booking-detail-p">
              {payment.holdActive}
              {booking.captureEligibleAt
                ? payment.captureScheduled(formatDateTime(booking.captureEligibleAt, dateLocale))
                : null}
            </p>
          ) : paymentPhase === "captured" ? (
            <p className="nx-muted nx-booking-detail-p">{payment.captured}</p>
          ) : paymentPhase === "canceled" || paymentPhase === "failed" ? (
            <p className="nx-muted nx-booking-detail-p">{payment.failed}</p>
          ) : null}
        </div>
      ) : null}

      {showReceiptBalancePayment ? (
        <div className="nx-col nx-gap-3">
          <h3 className="nx-h3">{payment.balanceTitle}</h3>
          <p className="nx-muted nx-booking-detail-p">{payment.balanceHint}</p>
          {errorCallout}
          <Btn
            className="nx-booking-detail-start"
            onClick={onPayBalance}
            disabled={!booking.paymentClientSecret}
          >
            {payment.payBalance}
          </Btn>
        </div>
      ) : null}
    </Section>
  );
}
