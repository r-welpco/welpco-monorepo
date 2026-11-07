/** Structural subset of the customer profile the readiness rules read. */
export interface CustomerReadinessProfile {
  address?: { streetAddress?: string | null } | null;
}

export type BookingReadinessGap = "address" | "payment";

export function hasCustomerHomeAddress(profile?: CustomerReadinessProfile | null): boolean {
  return !!profile?.address?.streetAddress?.trim();
}

export function getCustomerBookingGaps(params: {
  profile?: CustomerReadinessProfile | null;
  paymentMethodCount: number;
}): BookingReadinessGap[] {
  const gaps: BookingReadinessGap[] = [];
  if (!hasCustomerHomeAddress(params.profile)) {
    gaps.push("address");
  }
  if (params.paymentMethodCount <= 0) {
    gaps.push("payment");
  }
  return gaps;
}

export function firstBookingReadinessGap(
  params: Parameters<typeof getCustomerBookingGaps>[0],
): BookingReadinessGap | undefined {
  return getCustomerBookingGaps(params)[0];
}
