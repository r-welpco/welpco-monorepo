import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { shouldPollJob, welperNextStep } from "../next-step";

type B = Parameters<typeof welperNextStep>[0];

function booking(overrides: Partial<BookingItem> = {}): B {
  return {
    status: "accepted",
    paymentPhase: "authorized",
    cancellationSource: null,
    availableActions: ["cancel"],
    checkInAvailableAt: null,
    scheduledDate: "2026-11-12",
    scheduledStartTime: "14:00",
    timezoneName: "America/Toronto",
    ...overrides,
  } as B;
}

const BEFORE = Date.parse("2026-11-12T10:00:00Z");
const DURING = Date.parse("2026-11-12T18:30:00Z");

describe("welper next step", () => {
  it.each([
    [{ status: "pending" }, BEFORE, "respond", "warning"],
    [{ status: "pending", scheduledStartTime: "05:00" }, BEFORE, "tooLate", "warning"],
    [{}, BEFORE, "checkInLater", "info"],
    [{}, DURING, "checkInOpen", "success"],
    [{ paymentPhase: "scheduled" }, BEFORE, "checkInLater", "info"],
    [{ paymentPhase: "requires_action" }, DURING, "holdIssue", "warning"],
    [{ paymentPhase: "failed" }, BEFORE, "holdIssue", "warning"],
    [{ scheduledDate: null, scheduledStartTime: null }, BEFORE, "unscheduled", "warning"],
    [{ status: "in_progress" }, DURING, "inProgress", "success"],
    [{ status: "completed", paymentPhase: "captured" }, DURING, "completed", "neutral"],
    [{ status: "completed", paymentPhase: "requires_action" }, DURING, "awaitingCustomerApproval", "warning"],
    [{ status: "payment_released" }, DURING, "paid", "success"],
    [{ status: "cancelled", cancellationSource: "customer" }, DURING, "cancelledByCustomer", "danger"],
    [{ status: "cancelled", cancellationSource: "welper" }, DURING, "cancelledByYou", "danger"],
    [{ status: "cancelled", cancellationSource: "payment_authorization_deadline" }, DURING, "cancelledDeadline", "danger"],
    [{ status: "cancelled", cancellationSource: "admin" }, DURING, "cancelled", "danger"],
    [{ status: "declined" }, DURING, "declined", "danger"],
    [{ status: "disputed" }, DURING, "disputed", "warning"],
    [{ status: "no_show" }, DURING, "noShow", "danger"],
  ] as const)("%o at %d → %s", (overrides, now, key, tone) => {
    expect(welperNextStep(booking(overrides as Partial<BookingItem>), now)).toEqual({ key, tone });
  });

  it("polls only while the job can still change", () => {
    expect(shouldPollJob(booking({ status: "pending" }))).toBe(true);
    expect(shouldPollJob(booking({ status: "accepted" }))).toBe(true);
    expect(shouldPollJob(booking({ status: "in_progress" }))).toBe(true);
    expect(shouldPollJob(booking({ status: "completed" }))).toBe(false);
    expect(shouldPollJob(undefined)).toBe(false);
  });
});
