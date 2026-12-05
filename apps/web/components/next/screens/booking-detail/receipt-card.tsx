"use client";

import { Download, Paperclip } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Tooltip } from "@welpco/ui/tooltip";
import type { BookingItem, ReceiptEvidenceFile } from "@/lib/services/booking-service";
import {
  useCustomerBookingDetailLabels,
  useWelperBookingDetailLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { Badge, Callout, Divider, KeyValue, LinkBtn, Section } from "@/components/next/ui";
import { evidenceFilename, formatDateTime, isImageEvidence } from "./helpers";

/**
 * Evidence the welper attached to the receipt. Images open in a new tab from
 * a thumbnail grid; other files are download rows. A file whose signed URL is
 * missing stays listed but disabled, with a tooltip.
 */
function ReceiptEvidence({ files }: { files: ReceiptEvidenceFile[] }) {
  const t = useTranslations("next.bookingDetail");
  const welperDetail = useWelperBookingDetailLabels();
  const images = files.filter(isImageEvidence);
  const others = files.filter((file) => !isImageEvidence(file));

  return (
    <div className="nx-col nx-gap-3">
      <h3 className="nx-h3">{welperDetail.attachmentsTitle}</h3>
      {images.length > 0 ? (
        <div className="nx-booking-detail-evidence-grid">
          {images.map((file, index) => {
            const filename = evidenceFilename(file, welperDetail.attachmentFallback);
            const key = file.id ?? `${file.key}-${index}`;
            if (!file.signedUrl) {
              return (
                <Tooltip key={key} content={welperDetail.previewUnavailable}>
                  <span
                    role="img"
                    tabIndex={0}
                    className="nx-booking-detail-thumb nx-booking-detail-disabled"
                    aria-label={t("evidenceUnavailableAria", { name: filename })}
                  />
                </Tooltip>
              );
            }
            return (
              <a
                key={key}
                href={file.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("evidenceViewAria", { name: filename })}
                className="nx-booking-detail-thumb"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                <img src={file.signedUrl} alt="" loading="lazy" />
              </a>
            );
          })}
        </div>
      ) : null}
      {others.length > 0 ? (
        <div className="nx-col nx-gap-2">
          {others.map((file, index) => {
            const filename = evidenceFilename(file, welperDetail.attachmentFallback);
            const key = file.id ?? `${file.key}-${index}`;
            if (!file.signedUrl) {
              return (
                <Tooltip key={key} content={welperDetail.previewUnavailable}>
                  <span
                    tabIndex={0}
                    className="nx-booking-detail-file nx-booking-detail-disabled"
                    aria-label={t("evidenceUnavailableAria", { name: filename })}
                  >
                    <Paperclip size={16} aria-hidden />
                    {filename}
                  </span>
                </Tooltip>
              );
            }
            return (
              <a
                key={key}
                href={file.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("evidenceDownloadAria", { name: filename })}
                className="nx-booking-detail-file"
              >
                <Download size={16} aria-hidden />
                {filename}
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** The confirmed service receipt: billed time, amount, tax, notes, evidence. */
export function ReceiptCard({
  booking,
  receipt,
  canDownload,
  isOwnCustomer,
}: {
  booking: BookingItem;
  receipt: NonNullable<BookingItem["serviceReceipt"]>;
  canDownload: boolean;
  isOwnCustomer: boolean;
}) {
  const t = useTranslations("next.bookingDetail");
  const locale = useLocale();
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
      <KeyValue
        big
        label={welperDetail.amountCharged}
        value={welperDetail.formatCurrency(receipt.totalCents / 100)}
      />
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
          <ReceiptEvidence files={receipt.evidenceFiles} />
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
      {isOwnCustomer ? <Callout tone="gray">{t("receiptWrongAmount")}</Callout> : null}
    </Section>
  );
}
