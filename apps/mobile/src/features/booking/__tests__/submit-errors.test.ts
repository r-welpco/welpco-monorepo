import { ApiClientError } from "@welpco/api-client";
import { classifyCreateBookingError, promoErrorKey } from "../submit-errors";

const bad = (message: string, code?: string) =>
  new ApiClientError(message, 400, code, code ? { code, message } : { message, statusCode: 400 });

describe("classifyCreateBookingError", () => {
  it("routes account guards to the shared handler", () => {
    const verify = new ApiClientError("x", 403, "EMAIL_VERIFICATION_REQUIRED", { code: "EMAIL_VERIFICATION_REQUIRED" });
    expect(classifyCreateBookingError(verify)).toEqual({ kind: "accountGuard" });
    const signup = new ApiClientError("x", 403, undefined, { code: "SIGNUP_COMPLETION_REQUIRED" });
    expect(classifyCreateBookingError(signup)).toEqual({ kind: "accountGuard" });
  });

  it("reopens the card row when there's no default card", () => {
    expect(classifyCreateBookingError(bad("Add a payment method", "PAYMENT_METHOD_REQUIRED"))).toEqual({
      kind: "paymentMethod",
    });
  });

  it("keeps promo failures inline", () => {
    expect(classifyCreateBookingError(bad("Apply the promo code again", "PROMO_CHANGED"))).toEqual({
      kind: "promo",
      code: "PROMO_CHANGED",
    });
    expect(classifyCreateBookingError(bad("Used", "PROMO_ALREADY_USED"))).toMatchObject({ kind: "promo" });
  });

  it("recognizes a missing home address (400 without a code)", () => {
    expect(classifyCreateBookingError(bad("Add a complete home address in Settings before booking."))).toEqual({
      kind: "address",
    });
    expect(
      classifyCreateBookingError(
        bad("Your profile address must include street, city, province, and postal code before booking."),
      ),
    ).toEqual({ kind: "address" });
  });

  it("sends slot rejections back to the When step", () => {
    expect(
      classifyCreateBookingError(bad("The requested date and time are not available in the welper's schedule")),
    ).toMatchObject({ kind: "slot", reason: "unavailable" });
    expect(
      classifyCreateBookingError(bad("The welper has a scheduling conflict for the requested time slot")),
    ).toMatchObject({ kind: "slot", reason: "conflict" });
    expect(classifyCreateBookingError(bad("scheduledEndTime must be after scheduledStartTime"))).toMatchObject({
      kind: "slot",
      reason: "other",
      message: "scheduledEndTime must be after scheduledStartTime",
    });
  });

  it("separates offline and rate limits from other failures", () => {
    expect(classifyCreateBookingError(new ApiClientError("Network error occurred", 0))).toEqual({ kind: "offline" });
    expect(classifyCreateBookingError(new ApiClientError("Too many", 429))).toEqual({ kind: "rateLimited" });
    expect(classifyCreateBookingError(bad("Cannot book your own service"))).toEqual({
      kind: "other",
      message: "Cannot book your own service",
    });
    expect(classifyCreateBookingError(new Error("boom"))).toEqual({ kind: "other", message: null });
  });
});

describe("promoErrorKey", () => {
  const known = (key: string) => ["errors.PROMO_EXPIRED", "errors.PROMO_INVALID"].includes(key);

  it("maps known PROMO_* codes to their copy and anything else to PROMO_INVALID", () => {
    expect(promoErrorKey("PROMO_EXPIRED", known)).toBe("errors.PROMO_EXPIRED");
    expect(promoErrorKey("PROMO_SOMETHING_NEW", known)).toBe("errors.PROMO_INVALID");
    expect(promoErrorKey("EMAIL_VERIFICATION_REQUIRED", known)).toBe("errors.PROMO_INVALID");
    expect(promoErrorKey(undefined, known)).toBe("errors.PROMO_INVALID");
  });
});
