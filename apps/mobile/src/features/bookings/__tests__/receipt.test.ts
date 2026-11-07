import type { ServiceReceipt } from "@welpco/api-client/services/booking-service";
import { formatCadFromCents } from "@welpco/domain";
import { billedMinutes, formatDiscount, formatTaxRate, receiptBreakdown } from "../receipt";
import { buildTimeline } from "../timeline";

function receipt(overrides: Partial<ServiceReceipt> = {}): ServiceReceipt {
  return {
    id: "r1",
    bookingId: "b1",
    billingCheckInAt: "2026-11-05T14:00:00.000Z",
    billingCheckOutAt: "2026-11-05T16:30:00.000Z",
    hourlyRate: 40,
    subtotalCents: 10000,
    taxCents: 1300,
    taxRateBps: 1300,
    totalCents: 11300,
    currency: "cad",
    notes: null,
    confirmedAt: "2026-11-05T16:31:00.000Z",
    sentToCustomerAt: "2026-11-05T16:32:00.000Z",
    evidenceFiles: [],
    ...overrides,
  };
}

describe("receipt math", () => {
  it("computes billed time and the breakdown", () => {
    const r = receiptBreakdown(receipt());
    expect(r.billedMinutes).toBe(150);
    expect(r).toMatchObject({
      originalSubtotalCents: 10000,
      discountCents: 0,
      subtotalCents: 10000,
      taxCents: 1300,
      taxRatePercent: 13,
      totalCents: 11300,
      hasDiscount: false,
    });
  });

  it("shows the promo discount against the original subtotal", () => {
    const r = receiptBreakdown(receipt({ originalSubtotalCents: 10000, discountCents: 1000, subtotalCents: 9000 }));
    expect(r).toMatchObject({ originalSubtotalCents: 10000, discountCents: 1000, subtotalCents: 9000, hasDiscount: true });
    // Without originalSubtotalCents the original is rebuilt from subtotal + discount.
    expect(receiptBreakdown(receipt({ discountCents: 500, subtotalCents: 9500 })).originalSubtotalCents).toBe(10000);
  });

  it("never reports negative billed time", () => {
    expect(billedMinutes("2026-11-05T16:00:00Z", "2026-11-05T15:00:00Z")).toBe(0);
    expect(billedMinutes("nope", "2026-11-05T15:00:00Z")).toBe(0);
  });
});

describe("receipt formatting", () => {
  it("formats tax rates from basis points", () => {
    expect(formatTaxRate(1300, "en")).toBe("13%");
    expect(formatTaxRate(1497, "en")).toBe("14.97%");
    expect(formatTaxRate(1300, "fr")).toMatch(/^13\s%$/);
  });

  it("formats CAD amounts and discounts", () => {
    expect(formatCadFromCents(11300, "en")).toBe("$113.00");
    expect(formatCadFromCents(11300, "fr")).toMatch(/^113,00\s\$$/);
    expect(formatDiscount(1000, "en")).toBe("−$10.00");
  });
});

describe("timeline", () => {
  it("lists events in time order with the receipt", () => {
    const events = buildTimeline({
      createdAt: "2026-11-01T10:00:00Z",
      acceptedAt: "2026-11-01T11:00:00Z",
      checkedInAt: "2026-11-05T14:00:00Z",
      checkedOutAt: "2026-11-05T16:30:00Z",
      completedAt: "2026-11-05T16:33:00Z",
      cancelledAt: null,
      declinedAt: null,
      serviceReceipt: receipt(),
    });
    expect(events.map((e) => e.key)).toEqual(["created", "accepted", "checkedIn", "checkedOut", "receiptSent", "completed"]);
  });

  it("marks cancellations as terminal", () => {
    const events = buildTimeline({
      createdAt: "2026-11-01T10:00:00Z",
      acceptedAt: null,
      checkedInAt: null,
      checkedOutAt: null,
      completedAt: null,
      cancelledAt: "2026-11-02T10:00:00Z",
      declinedAt: null,
      serviceReceipt: null,
    });
    expect(events).toEqual([
      { key: "created", at: "2026-11-01T10:00:00Z", terminal: false },
      { key: "cancelled", at: "2026-11-02T10:00:00Z", terminal: true },
    ]);
  });
});
