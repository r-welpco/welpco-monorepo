import {
  computeSubtotalFromMinutes,
  receiptBillingDurationMinutes,
  snapReceiptBillingWindow,
} from "./booking-pricing";

export interface ReceiptPreviewInput {
  /** Hourly rate in dollars (the booking's `hourlyRate`). */
  hourlyRate: number | null | undefined;
  /** Billed start: a Date or anything `new Date()` parses (ISO string). */
  billingCheckInAt: Date | string | null | undefined;
  /** Billed end: a Date or anything `new Date()` parses (ISO string). */
  billingCheckOutAt: Date | string | null | undefined;
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Pre-tax receipt subtotal in cents for the finish-job preview: the billing
 * window is snapped to the 15-minute grid with the one-hour minimum (as the
 * BFF does), then priced at the hourly rate. 0 when the rate is missing or
 * the times are missing, invalid or not in order.
 */
export function receiptPreviewCents({
  hourlyRate,
  billingCheckInAt,
  billingCheckOutAt,
}: ReceiptPreviewInput): number {
  if (typeof hourlyRate !== "number" || !Number.isFinite(hourlyRate) || hourlyRate <= 0) return 0;
  const checkIn = toDate(billingCheckInAt);
  const checkOut = toDate(billingCheckOutAt);
  if (!checkIn || !checkOut || checkOut.getTime() <= checkIn.getTime()) return 0;
  const snapped = snapReceiptBillingWindow(checkIn, checkOut);
  const minutes = receiptBillingDurationMinutes(snapped.checkIn, snapped.checkOut);
  return Math.round(computeSubtotalFromMinutes(hourlyRate, minutes) * 100);
}
