import { describe, expect, it } from "vitest";
import { customerBookingAmount } from "./booking-amount";

describe("customer booking amount", () => {
  const visit = { status: "completed", totalPrice: 36 };
  it("keeps an in-progress visit at its estimate even with an early receipt", () => {
    expect(customerBookingAmount({ ...visit, status: "in_progress", serviceReceipt: { totalCents: 2070 } }))
      .toEqual({ kind: "estimate", dollars: 36 });
  });
  it("uses the same receipt for the list and detail, including zero", () => {
    for (const totalCents of [0, 2070]) {
      const expected = { kind: "receipt", dollars: totalCents / 100 };
      expect(customerBookingAmount({ ...visit, receiptTotalCents: totalCents })).toEqual(expected);
      expect(customerBookingAmount({ ...visit, serviceReceipt: { totalCents } })).toEqual(expected);
    }
  });
  it("does not infer a receipt from completion", () => {
    expect(customerBookingAmount(visit)?.kind).toBe("estimate");
    expect(customerBookingAmount({ ...visit, totalPrice: null })).toBeNull();
  });
  it("removes abandoned quotes and shows only an applicable fee", () => {
    for (const status of ["declined", "cancelled", "no_show"]) {
      expect(customerBookingAmount({ ...visit, status })).toBeNull();
    }
    expect(customerBookingAmount({ ...visit, status: "cancelled", cancellationFeeCents: 750 }))
      .toEqual({ kind: "fee", dollars: 7.5 });
  });
});
