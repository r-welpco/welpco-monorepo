import {
  computeOneHourHoldSubtotal,
  computeSubtotalFromMinutes,
  MAX_BOOKING_DURATION_MINUTES,
  MIN_BOOKING_DURATION_MINUTES,
} from "@welpco/domain";

export interface PromoEstimate {
  originalSubtotalCents: number;
  discountCents: number;
  subtotalCents: number;
}

/** Dollar amounts for the price preview (before tax). Null parts aren't known yet. */
export interface PriceSummary {
  hourlyRate: number;
  durationMinutes: number | null;
  /** Rate × duration. */
  estimatedSubtotal: number | null;
  /** One hour at the rate: what's held on the card once the welper accepts. */
  holdAmount: number;
  /** From the promo preview, when a code is active. */
  discount: number | null;
  discountedSubtotal: number | null;
  /** What to headline: the discounted subtotal when a promo applies, else the estimate. */
  total: number | null;
}

/** Same rules as web's booking summary, from the shared pricing helpers. */
export function computePriceSummary(input: {
  hourlyRate: number;
  durationMinutes: number | null;
  promo?: PromoEstimate | null;
}): PriceSummary {
  const { hourlyRate } = input;
  const duration =
    input.durationMinutes !== null &&
    input.durationMinutes >= MIN_BOOKING_DURATION_MINUTES &&
    input.durationMinutes <= MAX_BOOKING_DURATION_MINUTES
      ? input.durationMinutes
      : null;

  const estimatedSubtotal = duration !== null ? computeSubtotalFromMinutes(hourlyRate, duration) : null;
  const promo = duration !== null ? input.promo : null;
  // The promo preview prices the same window server-side; prefer its figures.
  const original = promo ? promo.originalSubtotalCents / 100 : estimatedSubtotal;
  const discount = promo ? promo.discountCents / 100 : null;
  const discountedSubtotal = promo ? promo.subtotalCents / 100 : null;

  return {
    hourlyRate,
    durationMinutes: duration,
    estimatedSubtotal: original,
    holdAmount: computeOneHourHoldSubtotal(hourlyRate),
    discount,
    discountedSubtotal,
    total: discountedSubtotal ?? original,
  };
}
