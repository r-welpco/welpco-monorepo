import { ApiClientError } from "@welpco/api-client";
import { classifyAcceptError, classifyCheckInError, classifyReceiptError } from "../errors";

function apiError(status: number, body: Record<string, unknown>) {
  const message = typeof body.message === "string" ? body.message : "Request failed";
  return new ApiClientError(message, status, typeof body.code === "string" ? body.code : undefined, body);
}

describe("accept errors", () => {
  it.each([
    [apiError(400, { code: "PAYOUT_ACCOUNT_REQUIRED", message: "Connect your payout account to accept bookings." }), "payout"],
    [apiError(400, { code: "PAYMENT_METHOD_REQUIRED", message: "Add a default payment method in Settings first." }), "customerCard"],
    [apiError(400, { code: "payment_requires_action", message: "The customer’s card requires additional authentication." }), "customerCard"],
    [apiError(400, { message: "Your card was declined." }), "customerCard"],
    [apiError(400, { message: "Payment authorization failed" }), "customerCard"],
    [apiError(400, { message: "The welper has a scheduling conflict for the requested time slot" }), "conflict"],
    [apiError(400, { message: "This booking is no longer pending (it may have been cancelled)." }), "gone"],
    [apiError(400, { message: 'Cannot transition from "cancelled" to "accepted"' }), "gone"],
    [apiError(404, { message: "Booking not found" }), "gone"],
    [apiError(500, { message: "Internal server error" }), "generic"],
    [new Error("boom"), "generic"],
  ])("%#: → %s", (error, kind) => {
    expect(classifyAcceptError(error)).toBe(kind);
  });
});

describe("check-in errors", () => {
  it("maps the BFF codes", () => {
    expect(classifyCheckInError(apiError(400, { code: "CHECK_IN_TOO_EARLY" }))).toBe("tooEarly");
    expect(classifyCheckInError(apiError(400, { code: "BOOKING_SCHEDULE_UNAVAILABLE" }))).toBe("noSchedule");
    expect(classifyCheckInError(apiError(400, { message: "Something else" }))).toBe("generic");
  });
});

describe("receipt errors", () => {
  it.each([
    ["Billing check-out must be after check-in", "endBeforeStart"],
    ["Billing duration must be at least 1 hour", "minDuration"],
    ["Billing duration cannot exceed 12 hours", "maxDuration"],
    ["Billing check-out cannot be more than 1 hour in the future", "checkOutFuture"],
    ["Billing check-in is too far before the scheduled start", "checkInTooEarly"],
    ["Billing check-out is too far after the scheduled end", "checkOutTooLate"],
    ["You can only submit a service receipt while the booking is in progress.", "notInProgress"],
    ["Receipt can only be prepared while the booking is in progress", "notInProgress"],
    ["Something unexpected", "generic"],
  ])("%s → %s", (message, kind) => {
    expect(classifyReceiptError(apiError(400, { message }))).toBe(kind);
  });

  it("treats non-400s as generic", () => {
    expect(classifyReceiptError(apiError(500, { message: "Billing duration cannot exceed 12 hours" }))).toBe("generic");
  });
});
