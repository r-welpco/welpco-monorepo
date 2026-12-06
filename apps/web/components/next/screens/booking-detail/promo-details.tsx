"use client";

import { Tag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Divider, KeyValue, Section } from "@/components/next/ui";
import type { BookingItem } from "@/lib/services/booking-service";

/** The promo code on a booking and, once there is a receipt, what it took off. */
export function PromoDetails({ booking }: { booking: BookingItem }) {
  const t = useTranslations("dashboard.promo");
  const locale = useLocale();
  if (!booking.promo) return null;

  const money = (cents: number) =>
    new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", { style: "currency", currency: "CAD" }).format(
      cents / 100,
    );
  const receipt = booking.serviceReceipt;

  return (
    <Section gap={12}>
      <span className="nx-booking-detail-promo">
        <Tag size={18} aria-hidden />
        <span className="nx-strong">
          {t("applied", { code: booking.promo.code, percentage: booking.promo.percentage })}
        </span>
      </span>
      <span className="nx-muted">{t("holdNote")}</span>
      {receipt ? (
        <>
          <Divider />
          <KeyValue
            label={t("originalSubtotal")}
            value={money(receipt.originalSubtotalCents ?? receipt.subtotalCents)}
          />
          <KeyValue
            label={t("discount")}
            value={<span className="nx-booking-detail-saving">−{money(receipt.discountCents ?? 0)}</span>}
          />
          <KeyValue label={t("discountedSubtotal")} value={money(receipt.subtotalCents)} />
        </>
      ) : null}
    </Section>
  );
}
