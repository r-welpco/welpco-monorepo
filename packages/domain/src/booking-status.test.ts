import { describe, expect, it } from "vitest";
import {
  BOOKING_STATUSES,
  bookingStatusKey,
  bookingStatusTone,
  canCancelBooking,
  canReviewBooking,
  customerNeedsAction,
  isPastBooking,
  isUpcomingBooking,
} from "./booking-status";

describe("upcoming / past", () => {
  it("puts every status in exactly one group", () => {
    for (const status of BOOKING_STATUSES) {
      expect(isUpcomingBooking({ status }) !== isPastBooking({ status })).toBe(true);
    }
  });

  it("groups active statuses as upcoming", () => {
    expect(["pending", "accepted", "in_progress"].every((status) => isUpcomingBooking({ status }))).toBe(true);
    expect(isPastBooking({ status: "cancelled" })).toBe(true);
    expect(isUpcomingBooking({ status: "unknown" })).toBe(false);
    expect(isPastBooking({ status: "unknown" })).toBe(false);
  });

  it("works as an array filter", () => {
    const list = [{ status: "pending" }, { status: "completed" }];
    expect(list.filter(isUpcomingBooking)).toEqual([{ status: "pending" }]);
  });
});

describe("bookingStatusTone", () => {
  it("mirrors the web badge colours", () => {
    expect(bookingStatusTone("pending")).toBe("warning");
    expect(bookingStatusTone("accepted")).toBe("info");
    expect(bookingStatusTone("in_progress")).toBe("success");
    expect(bookingStatusTone("completed")).toBe("neutral");
    expect(bookingStatusTone("payment_released")).toBe("success");
    expect(bookingStatusTone("disputed")).toBe("warning");
    for (const s of ["cancelled", "declined", "no_show"]) expect(bookingStatusTone(s)).toBe("danger");
    expect(bookingStatusTone("something_new")).toBe("neutral");
  });
});

describe("customerNeedsAction", () => {
  it("flags payments that need the customer", () => {
    expect(customerNeedsAction({ status: "completed", paymentPhase: "requires_action" })).toBe(true);
    expect(customerNeedsAction({ status: "accepted", paymentAuthorizationStatus: "failed" })).toBe(true);
    expect(customerNeedsAction({ status: "accepted", paymentAuthorizationStatus: "requires_action" })).toBe(true);
    expect(customerNeedsAction({ status: "accepted", paymentPhase: "failed" })).toBe(true);
  });

  it("ignores healthy or unrelated bookings", () => {
    expect(customerNeedsAction({ status: "accepted", paymentPhase: "authorized", paymentAuthorizationStatus: "authorized" })).toBe(false);
    expect(customerNeedsAction({ status: "pending", paymentAuthorizationStatus: "failed" })).toBe(false);
    expect(customerNeedsAction({ status: "cancelled", paymentPhase: "failed" })).toBe(false);
  });
});

describe("canReviewBooking / canCancelBooking", () => {
  it("opens reviews after completion", () => {
    expect(canReviewBooking("completed")).toBe(true);
    expect(canReviewBooking("payment_released")).toBe(true);
    expect(canReviewBooking("in_progress")).toBe(false);
  });

  it("reads availableActions", () => {
    expect(canCancelBooking(["view", "cancel"])).toBe(true);
    expect(canCancelBooking(["view"])).toBe(false);
    expect(canCancelBooking(undefined)).toBe(false);
    expect(canCancelBooking(null)).toBe(false);
  });
});

it("uses the viewer's pending label and a neutral fallback", () => {
  expect(bookingStatusKey("pending")).toBe("pendingCustomer");
  expect(bookingStatusKey("pending", true)).toBe("pendingWelper");
  expect(bookingStatusKey("payment_released")).toBe("completed");
  expect(bookingStatusKey("unrecognized")).toBe("unknown");
});
