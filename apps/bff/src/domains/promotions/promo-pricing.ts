import { BadRequestException } from "@nestjs/common";

export type PromoSnapshot = {
  id: string;
  code: string;
  percentage: number;
  revision: string;
  usageType: "once_per_customer" | "reusable";
};

export function promoPricing(originalSubtotalCents: number, percentage = 0) {
  const discountCents = Math.round((originalSubtotalCents * percentage) / 100);
  const subtotalCents = originalSubtotalCents - discountCents;
  if (percentage && subtotalCents < 50) {
    throw new BadRequestException({
      code: "PROMO_MINIMUM_AMOUNT",
      message: "This discount leaves less than CAD 0.50 for this service.",
    });
  }
  return { originalSubtotalCents, discountCents, subtotalCents };
}

/** Use cumulative refunds to avoid rounding drift across incremental refunds. */
export function promoWelperRefundCents(
  grossCents: number,
  refundedCents: number,
  paidCents: number,
): number {
  if (paidCents <= 0 || refundedCents <= 0) return 0;
  return Math.min(
    grossCents,
    Math.round((grossCents * refundedCents) / paidCents),
  );
}
