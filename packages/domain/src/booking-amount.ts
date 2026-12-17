interface VisitPrice {
  status: string;
  totalPrice: number | null;
  receiptTotalCents?: number;
  serviceReceipt?: { totalCents: number } | null;
  cancellationFeeCents?: number | null;
}

type CustomerAmount = { kind: "estimate" | "receipt" | "fee"; dollars: number };

/** A booking estimate is not a charge. A receipt can also exist before checkout. */
export function customerBookingAmount(booking: VisitPrice): CustomerAmount | null {
  switch (booking.status) {
    case "cancelled":
    case "no_show":
    case "declined":
      return booking.cancellationFeeCents != null && booking.cancellationFeeCents > 0
        ? { kind: "fee", dollars: booking.cancellationFeeCents / 100 }
        : null;
    case "completed":
    case "payment_released":
    case "disputed": {
      const cents = booking.serviceReceipt?.totalCents ?? booking.receiptTotalCents;
      if (cents != null) return { kind: "receipt", dollars: cents / 100 };
    }
  }
  return booking.totalPrice != null ? { kind: "estimate", dollars: booking.totalPrice } : null;
}
