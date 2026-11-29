import { describe, expect, it } from "vitest";
import {
  firstBookingReadinessGap,
  getCustomerBookingGaps,
  hasCustomerHomeAddress,
} from "./customer-booking-readiness";

const withAddress = { address: { streetAddress: "123 Main St" } };

describe("hasCustomerHomeAddress", () => {
  it("needs a non-blank street address", () => {
    expect(hasCustomerHomeAddress(withAddress)).toBe(true);
    expect(hasCustomerHomeAddress({ address: { streetAddress: "   " } })).toBe(false);
    expect(hasCustomerHomeAddress({ address: null })).toBe(false);
    expect(hasCustomerHomeAddress(null)).toBe(false);
    expect(hasCustomerHomeAddress(undefined)).toBe(false);
  });
});

describe("getCustomerBookingGaps", () => {
  it("lists address before payment", () => {
    expect(getCustomerBookingGaps({ profile: null, paymentMethodCount: 0 })).toEqual(["address", "payment"]);
    expect(firstBookingReadinessGap({ profile: null, paymentMethodCount: 0 })).toBe("address");
  });

  it("returns no gaps when ready", () => {
    expect(getCustomerBookingGaps({ profile: withAddress, paymentMethodCount: 1 })).toEqual([]);
    expect(firstBookingReadinessGap({ profile: withAddress, paymentMethodCount: 2 })).toBeUndefined();
  });

  it("flags payment only", () => {
    expect(getCustomerBookingGaps({ profile: withAddress, paymentMethodCount: 0 })).toEqual(["payment"]);
  });
});
