"use client";
import { useLocale, useTranslations } from "next-intl";
import { Card, Flex, Text } from "@welpco/ui";
import type { BookingItem } from "@/lib/services/booking-service";

export function BookingPromoDetails({ booking }: { booking: BookingItem }) {
  const t = useTranslations("dashboard.promo");
  const locale = useLocale();
  if (!booking.promo) return null;
  const money = (cents: number) =>
    new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", {
      style: "currency",
      currency: "CAD",
    }).format(cents / 100);
  const receipt = booking.serviceReceipt;
  return (
    <Card>
      <Flex direction="column" gap="2">
        <Text weight="bold" color="green">
        {t("applied", {
            code: booking.promo.code,
            percentage: booking.promo.percentage,
          })}
        </Text>
        <Text size="2" color="gray">
          {t("holdNote")}
        </Text>
        {receipt && (
          <>
            <Flex justify="between">
              <Text>{t("originalSubtotal")}</Text>
              <Text>
                {money(receipt.originalSubtotalCents ?? receipt.subtotalCents)}
              </Text>
            </Flex>
            <Flex justify="between">
              <Text>{t("discount")}</Text>
              <Text color="green">−{money(receipt.discountCents ?? 0)}</Text>
            </Flex>
            <Flex justify="between">
              <Text>{t("discountedSubtotal")}</Text>
              <Text>{money(receipt.subtotalCents)}</Text>
            </Flex>
          </>
        )}
      </Flex>
    </Card>
  );
}
