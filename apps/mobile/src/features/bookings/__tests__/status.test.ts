import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { holdLine, needsExtraChargeApproval, needsHoldApproval, nextStep, primaryAction, shouldPollBooking } from "../status";

type B = Parameters<typeof nextStep>[0];

function booking(overrides: Partial<BookingItem> = {}): B {
  return {
    status: "accepted",
    totalPrice: 120,
    paymentPhase: "none",
    paymentClientSecret: null,
    paymentAuthorizationFailureCode: null,
    paymentAuthorizationDueAt: null,
    paymentAuthorizationDeadlineAt: null,
    captureEligibleAt: null,
    cancellationSource: null,
    cancellationFeeCents: 0,
    checkedInAt: null,
    ...overrides,
  } as B;
}

describe("next step per status and payment phase", () => {
  it.each([
    [{ status: "pending" }, "pending", false],
    [{ paymentPhase: "none" }, "holdPlacing", false],
    [{ paymentPhase: "scheduled" }, "holdScheduled", false],
    [{ paymentPhase: "authorized" }, "confirmed", false],
    [{ paymentPhase: "requires_action" }, "holdNeedsAction", true],
    [{ paymentPhase: "failed" }, "holdFailed", true],
    [{ paymentPhase: "pending" }, "holdPending", true],
    [{ paymentPhase: "canceled" }, "holdCanceled", true],
    [{ paymentPhase: "canceled", paymentAuthorizationFailureCode: "authorization_expired" }, "holdExpired", true],
    [{ status: "in_progress", paymentPhase: "authorized" }, "inProgress", false],
    [{ status: "completed", paymentPhase: "requires_action", paymentClientSecret: "pi_1_secret_2" }, "extraCharge", true],
    [{ status: "completed", paymentPhase: "authorized" }, "completedAwaitingCapture", false],
    [{ status: "completed", paymentPhase: "captured" }, "completed", false],
    [{ status: "payment_released", paymentPhase: "captured" }, "paymentReleased", false],
    [{ status: "cancelled" }, "cancelled", false],
    [{ status: "cancelled", cancellationFeeCents: 3000 }, "cancelledWithFee", false],
    [{ status: "cancelled", cancellationSource: "welper" }, "cancelledByWelper", false],
    [{ status: "cancelled", cancellationSource: "payment_authorization_deadline" }, "cancelledDeadline", false],
    [{ status: "declined" }, "declined", false],
    [{ status: "disputed" }, "disputed", false],
    [{ status: "no_show" }, "noShow", false],
  ] as const)("%j → %s", (overrides, key, actionNeeded) => {
    const step = nextStep(booking(overrides as Partial<BookingItem>));
    expect(step.key).toBe(key);
    expect(step.actionNeeded).toBe(actionNeeded);
  });

  it("carries the authorization deadline when the hold needs approval", () => {
    const step = nextStep(booking({ paymentPhase: "failed", paymentAuthorizationDeadlineAt: "2026-11-10T15:00:00Z" }));
    expect(step.deadlineAt).toBe("2026-11-10T15:00:00Z");
    expect(step.tone).toBe("danger");
  });

  it("treats a free accepted booking as confirmed", () => {
    expect(nextStep(booking({ totalPrice: 0 })).key).toBe("confirmed");
  });
});

describe("primary action", () => {
  it("asks to approve the hold first", () => {
    expect(primaryAction(booking({ paymentPhase: "requires_action" }), undefined)).toBe("approveHold");
    expect(needsHoldApproval(booking({ paymentPhase: "authorized" }))).toBe(false);
    expect(needsHoldApproval(booking({ paymentPhase: "failed", totalPrice: null }))).toBe(false);
  });

  it("asks to approve an extra charge only with a client secret", () => {
    const completed = { status: "completed" as const, paymentPhase: "requires_action" as const };
    expect(primaryAction(booking({ ...completed, paymentClientSecret: "pi_secret" }), true)).toBe("approveExtraCharge");
    expect(needsExtraChargeApproval(booking({ ...completed, paymentClientSecret: null }))).toBe(false);
  });

  it("offers a review once completed and none exists", () => {
    expect(primaryAction(booking({ status: "completed", paymentPhase: "captured" }), false)).toBe("review");
    expect(primaryAction(booking({ status: "payment_released", paymentPhase: "captured" }), true)).toBeNull();
    // Unknown while the review loads: no flicker of the button.
    expect(primaryAction(booking({ status: "completed", paymentPhase: "captured" }), undefined)).toBeNull();
    expect(primaryAction(booking({ status: "cancelled" }), false)).toBeNull();
  });
});

describe("polling", () => {
  it.each([
    [{ status: "pending" }, true],
    [{ status: "accepted", paymentPhase: "none" }, true],
    [{ status: "accepted", paymentPhase: "scheduled" }, true],
    [{ status: "accepted", paymentPhase: "pending" }, true],
    [{ status: "accepted", paymentPhase: "requires_action" }, true],
    [{ status: "accepted", paymentPhase: "authorized" }, false],
    [{ status: "accepted", paymentPhase: "failed" }, false],
    [{ status: "completed", paymentPhase: "captured" }, false],
  ] as const)("%j → %s", (overrides, expected) => {
    expect(shouldPollBooking(booking(overrides as Partial<BookingItem>) as BookingItem)).toBe(expected);
  });

  it("doesn't poll before the booking loads", () => {
    expect(shouldPollBooking(undefined)).toBe(false);
  });
});

describe("hold line", () => {
  it("describes each payment phase", () => {
    expect(holdLine(booking({ paymentPhase: "scheduled", paymentAuthorizationDueAt: "2026-11-09T14:00:00Z" }))).toEqual({
      key: "scheduled",
      at: "2026-11-09T14:00:00Z",
    });
    expect(holdLine(booking({ paymentPhase: "scheduled" }))).toEqual({ key: "scheduledNoDate" });
    expect(holdLine(booking({ paymentPhase: "none" }))).toEqual({ key: "placing" });
    expect(holdLine(booking({ paymentPhase: "requires_action" }))).toEqual({ key: "needsApproval" });
    expect(holdLine(booking({ paymentPhase: "authorized", captureEligibleAt: "2026-11-12T00:00:00Z" }))).toEqual({
      key: "authorizedUntil",
      at: "2026-11-12T00:00:00Z",
    });
    expect(holdLine(booking({ status: "completed", paymentPhase: "captured" }))).toEqual({ key: "captured" });
    expect(holdLine(booking({ status: "completed", paymentPhase: "failed" }))).toEqual({ key: "failed" });
  });

  it("stays quiet before acceptance and for free cancellations", () => {
    expect(holdLine(booking({ status: "pending" }))).toBeNull();
    expect(holdLine(booking({ status: "cancelled", paymentPhase: "canceled" }))).toBeNull();
    expect(holdLine(booking({ status: "cancelled", cancellationFeeCents: 2500, paymentPhase: "captured" }))).toEqual({
      key: "captured",
    });
  });
});
