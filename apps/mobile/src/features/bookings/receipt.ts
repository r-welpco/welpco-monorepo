/**
 * Service receipt math for the native receipt (D8). Receipt amounts are in
 * cents; `hourlyRate` is in dollars (as the BFF sends it). Pure and tested.
 */
import type { ServiceReceipt } from "@welpco/api-client/services/booking-service";
import { formatCadFromCents } from "@welpco/domain";

export interface ReceiptBreakdown {
  /** Billed time between billing check-in and check-out, in minutes. */
  billedMinutes: number;
  /** Subtotal before the promo discount (equals `subtotalCents` without one). */
  originalSubtotalCents: number;
  discountCents: number;
  subtotalCents: number;
  taxCents: number;
  /** Tax rate in percent, e.g. 13 or 14.975. */
  taxRatePercent: number;
  totalCents: number;
  hasDiscount: boolean;
}

export function billedMinutes(checkInAt: string, checkOutAt: string): number {
  const start = new Date(checkInAt).getTime();
  const end = new Date(checkOutAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / 60_000));
}

export function receiptBreakdown(receipt: ServiceReceipt): ReceiptBreakdown {
  const discountCents = Math.max(0, receipt.discountCents ?? 0);
  return {
    billedMinutes: billedMinutes(receipt.billingCheckInAt, receipt.billingCheckOutAt),
    originalSubtotalCents: receipt.originalSubtotalCents ?? receipt.subtotalCents + discountCents,
    discountCents,
    subtotalCents: receipt.subtotalCents,
    taxCents: receipt.taxCents,
    taxRatePercent: (receipt.taxRateBps ?? 0) / 100,
    totalCents: receipt.totalCents,
    hasDiscount: discountCents > 0,
  };
}

/** Tax rate as a localized percent, e.g. 1300 bps → "13%" (en) / "13 %" (fr); 1497 → "14.97%". */
export function formatTaxRate(taxRateBps: number, locale: string): string {
  return new Intl.NumberFormat(locale.startsWith("fr") ? "fr-CA" : "en-CA", {
    style: "percent",
    maximumFractionDigits: 3,
  }).format((taxRateBps ?? 0) / 10_000);
}

/** CAD from cents with an explicit minus for discounts, e.g. "−$5.00". */
export function formatDiscount(cents: number, locale: string): string {
  return `−${formatCadFromCents(Math.abs(cents), locale)}`;
}
