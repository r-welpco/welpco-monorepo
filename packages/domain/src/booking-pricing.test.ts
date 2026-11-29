import { describe, expect, it } from "vitest";
import {
  BOOKING_HOLD_DURATION_HOURS,
  ceilToReceiptBillingStep,
  computeOneHourHoldSubtotal,
  computeSubtotalFromMinutes,
  floorToReceiptBillingStep,
  MAX_BOOKING_DURATION_MINUTES,
  MIN_BOOKING_DURATION_MINUTES,
  receiptBillingDurationMinutes,
  roundMoney,
  snapReceiptBillingWindow,
} from "./booking-pricing";

const at = (h: number, m: number, s = 0) => new Date(2026, 10, 6, h, m, s, 0);

describe("booking pricing constants", () => {
  it("mirror the BFF bounds", () => {
    expect(BOOKING_HOLD_DURATION_HOURS).toBe(1);
    expect(MIN_BOOKING_DURATION_MINUTES).toBe(60);
    expect(MAX_BOOKING_DURATION_MINUTES).toBe(720);
  });
});

describe("roundMoney", () => {
  it("rounds to cents", () => {
    expect(roundMoney(10.005)).toBe(10.01);
    expect(roundMoney(10.004)).toBe(10);
    expect(roundMoney(33.333333)).toBe(33.33);
  });
});

describe("computeSubtotalFromMinutes", () => {
  it("prorates the hourly rate", () => {
    expect(computeSubtotalFromMinutes(40, 90)).toBe(60);
    expect(computeSubtotalFromMinutes(25, 50)).toBe(20.83);
  });

  it("returns 0 for non-positive inputs", () => {
    expect(computeSubtotalFromMinutes(0, 60)).toBe(0);
    expect(computeSubtotalFromMinutes(40, 0)).toBe(0);
    expect(computeSubtotalFromMinutes(-5, 60)).toBe(0);
  });
});

describe("computeOneHourHoldSubtotal", () => {
  it("is one hour at the welper rate", () => {
    expect(computeOneHourHoldSubtotal(37.5)).toBe(37.5);
  });
});

describe("receipt billing grid", () => {
  it("floors check-in and ceils check-out to 15 minutes", () => {
    expect(floorToReceiptBillingStep(at(9, 7, 30)).getTime()).toBe(at(9, 0).getTime());
    expect(ceilToReceiptBillingStep(at(10, 1)).getTime()).toBe(at(10, 15).getTime());
  });

  it("leaves on-grid times alone", () => {
    expect(floorToReceiptBillingStep(at(9, 15)).getTime()).toBe(at(9, 15).getTime());
    expect(ceilToReceiptBillingStep(at(9, 15)).getTime()).toBe(at(9, 15).getTime());
  });

  it("enforces the one-hour minimum", () => {
    const { checkIn, checkOut } = snapReceiptBillingWindow(at(9, 5), at(9, 20));
    expect(checkIn.getTime()).toBe(at(9, 0).getTime());
    expect(checkOut.getTime()).toBe(at(10, 0).getTime());
    expect(receiptBillingDurationMinutes(checkIn, checkOut)).toBe(60);
  });

  it("keeps longer windows snapped", () => {
    const { checkIn, checkOut } = snapReceiptBillingWindow(at(9, 5), at(11, 50));
    expect(receiptBillingDurationMinutes(checkIn, checkOut)).toBe(180);
  });
});
