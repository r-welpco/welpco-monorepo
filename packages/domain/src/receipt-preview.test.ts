import { describe, expect, it } from "vitest";
import { receiptPreviewCents } from "./receipt-preview";

// Local wall-clock times: the billing grid snaps in local time.
const at = (h: number, m: number) => new Date(2026, 5, 15, h, m, 0, 0);

describe("receiptPreviewCents", () => {
  it("snaps check-in down and check-out up to 15 minutes, then prices the window", () => {
    // 10:07 → 10:00, 11:52 → 12:00 = 2 h at $40.
    expect(receiptPreviewCents({ hourlyRate: 40, billingCheckInAt: at(10, 7), billingCheckOutAt: at(11, 52) })).toBe(8000);
  });

  it("bills at least one hour", () => {
    expect(receiptPreviewCents({ hourlyRate: 40, billingCheckInAt: at(10, 0), billingCheckOutAt: at(10, 20) })).toBe(4000);
  });

  it("rounds to the cent like computeSubtotalFromMinutes", () => {
    // 75 min at $37.50 = $46.875 → $46.88.
    expect(receiptPreviewCents({ hourlyRate: 37.5, billingCheckInAt: at(10, 0), billingCheckOutAt: at(11, 15) })).toBe(4688);
  });

  it("accepts ISO strings", () => {
    expect(
      receiptPreviewCents({
        hourlyRate: 30,
        billingCheckInAt: at(9, 0).toISOString(),
        billingCheckOutAt: at(11, 30).toISOString(),
      }),
    ).toBe(7500);
  });

  it("is 0 for a missing rate, missing or invalid times, or times out of order", () => {
    expect(receiptPreviewCents({ hourlyRate: null, billingCheckInAt: at(9, 0), billingCheckOutAt: at(10, 0) })).toBe(0);
    expect(receiptPreviewCents({ hourlyRate: 0, billingCheckInAt: at(9, 0), billingCheckOutAt: at(10, 0) })).toBe(0);
    expect(receiptPreviewCents({ hourlyRate: 30, billingCheckInAt: null, billingCheckOutAt: at(10, 0) })).toBe(0);
    expect(receiptPreviewCents({ hourlyRate: 30, billingCheckInAt: "nope", billingCheckOutAt: at(10, 0) })).toBe(0);
    expect(receiptPreviewCents({ hourlyRate: 30, billingCheckInAt: at(10, 0), billingCheckOutAt: at(10, 0) })).toBe(0);
    expect(receiptPreviewCents({ hourlyRate: 30, billingCheckInAt: at(11, 0), billingCheckOutAt: at(10, 0) })).toBe(0);
  });
});
