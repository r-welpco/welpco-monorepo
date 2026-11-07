import { computePriceSummary } from "../pricing";

describe("computePriceSummary", () => {
  it("estimates rate × duration and a one-hour hold", () => {
    expect(computePriceSummary({ hourlyRate: 32.5, durationMinutes: 150 })).toEqual({
      hourlyRate: 32.5,
      durationMinutes: 150,
      estimatedSubtotal: 81.25,
      holdAmount: 32.5,
      discount: null,
      discountedSubtotal: null,
      total: 81.25,
    });
  });

  it("only shows the hold until the window is a valid length", () => {
    for (const durationMinutes of [null, 45, 780]) {
      const summary = computePriceSummary({ hourlyRate: 30, durationMinutes });
      expect(summary).toMatchObject({ durationMinutes: null, estimatedSubtotal: null, total: null, holdAmount: 30 });
    }
  });

  it("uses the promo preview's cents for the discounted total", () => {
    const summary = computePriceSummary({
      hourlyRate: 30,
      durationMinutes: 120,
      promo: { originalSubtotalCents: 6000, discountCents: 600, subtotalCents: 5400 },
    });
    expect(summary).toMatchObject({ estimatedSubtotal: 60, discount: 6, discountedSubtotal: 54, total: 54, holdAmount: 30 });
  });

  it("ignores a promo estimate without a valid duration", () => {
    const summary = computePriceSummary({
      hourlyRate: 30,
      durationMinutes: null,
      promo: { originalSubtotalCents: 6000, discountCents: 600, subtotalCents: 5400 },
    });
    expect(summary.discount).toBeNull();
    expect(summary.total).toBeNull();
  });
});
