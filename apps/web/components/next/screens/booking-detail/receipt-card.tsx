"use client";

import { Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { BookingItem } from "@/lib/services/booking-service";
import {
  useCustomerBookingDetailLabels,
  useWelperBookingDetailLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { Badge, Callout, Divider, KeyValue, LinkBtn, Section, TextLink } from "@/components/next/ui";
import { EvidenceFiles } from "./evidence-files";
import { formatDateTime } from "./helpers";

/** The confirmed service receipt: billed time, amount, tax, notes, evidence. */
export function ReceiptCard({
  booking,
  receipt,
  canDownload,
  isOwnCustomer,
  canReportProblem,
}: {
  booking: BookingItem;
  receipt: NonNullable<BookingItem["serviceReceipt"]>;
  canDownload: boolean;
  isOwnCustomer: boolean;
  canReportProblem: boolean;
}) {
  const t = useTranslations("next.bookingDetail");
  const locale = useLocale();
  const support = useTranslations("dashboard.customerSupport");
  const amount = useTranslations("next.bookings.amount");
  const welperDetail = useWelperBookingDetailLabels();
  const customerDetail = useCustomerBookingDetailLabels();
  const dateLocale = useDateFnsLocale();
  const money = (cents: number) =>
    new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", {
      style: "currency",
      currency: receipt.currency.toUpperCase(),
      currencyDisplay: "code",
    }).format(cents / 100);

  return (
    <Section
      title={welperDetail.serviceReceiptTitle}
      right={<Badge tone="green">{welperDetail.confirmed}</Badge>}
      gap={14}
    >
      <p className="nx-muted nx-booking-detail-p">{welperDetail.serviceReceiptSubtitle}</p>
      <KeyValue
        label={welperDetail.billingPeriod}
        value={`${formatDateTime(receipt.billingCheckInAt, dateLocale)} — ${formatDateTime(receipt.billingCheckOutAt, dateLocale)}`}
      />
      <KeyValue
        label={welperDetail.rateOnReceipt}
        value={welperDetail.ratePerHour(welperDetail.formatCurrency(receipt.hourlyRate))}
      />
      {typeof receipt.subtotalCents === "number" ? (
        <>
          <KeyValue label={t("subtotal")} value={money(receipt.subtotalCents)} />
          <KeyValue label={t("tax")} value={money(receipt.taxCents)} />
        </>
      ) : null}
      <Divider />
      <div className="nx-booking-receipt-total">
        <KeyValue
          big
          label={booking.paymentPhase === "captured" ? welperDetail.amountCharged : amount("receipt")}
          value={welperDetail.formatCurrency(receipt.totalCents / 100)}
        />
      </div>
      {receipt.notes ? (
        <div className="nx-col nx-gap-1">
          <h3 className="nx-h3">{t("notesFromWelper")}</h3>
          <p className="nx-booking-detail-p" style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
            {receipt.notes}
          </p>
        </div>
      ) : null}
      {receipt.evidenceFiles.length > 0 ? (
        <>
          <Divider />
          <EvidenceFiles files={receipt.evidenceFiles} title={welperDetail.attachmentsTitle} />
        </>
      ) : null}
      {canDownload ? (
        <LinkBtn
          href={`/dashboard/bookings/${booking.id}/receipt?print=1`}
          external
          variant="secondary"
          className="nx-booking-detail-start"
        >
          <Download size={16} aria-hidden />
          {customerDetail.downloadReceipt}
        </LinkBtn>
      ) : null}
      {isOwnCustomer && (canReportProblem ? (
        <Callout tone="gray">{t("receiptWrongAmount")}</Callout>
      ) : (
        <TextLink href="/dashboard/settings?tab=support">{support("title")}</TextLink>
      ))}
    </Section>
  );
}
