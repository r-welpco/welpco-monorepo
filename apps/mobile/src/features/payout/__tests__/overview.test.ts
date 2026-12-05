import { bankLine, nextPayout } from "../overview";

describe("bankLine", () => {
  it("names the bank when Stripe gives one", () => {
    expect(bankLine({ bankName: " RBC ", last4: "6789" })).toEqual({ key: "bankNamed", bank: "RBC", last4: "6789" });
  });
  it("falls back to the last digits, then to Stripe", () => {
    expect(bankLine({ bankName: null, last4: "6789" })).toEqual({ key: "bankEnding", last4: "6789" });
    expect(bankLine(null)).toEqual({ key: "bankUnknown" });
    expect(bankLine(undefined)).toEqual({ key: "bankUnknown" });
  });
});

describe("nextPayout", () => {
  it("is the scheduled payout when there is money in it", () => {
    expect(nextPayout({ nextPayoutDate: "2026-12-07", nextPayoutCents: 12000 })).toEqual({ date: "2026-12-07", cents: 12000 });
  });
  it("is nothing without a date or an amount", () => {
    expect(nextPayout({ nextPayoutDate: null, nextPayoutCents: 0 })).toBeNull();
    expect(nextPayout({ nextPayoutDate: "2026-12-07", nextPayoutCents: 0 })).toBeNull();
    expect(nextPayout(undefined)).toBeNull();
  });
});
