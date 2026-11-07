import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canMessageBookingParticipant, canReportDisputeForBooking } from "./dispute-report-window";

const NOW = new Date("2026-11-06T12:00:00Z");
const future = "2026-11-07T12:00:00Z";
const past = "2026-11-05T12:00:00Z";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("canReportDisputeForBooking", () => {
  it("is always open while in progress", () => {
    expect(canReportDisputeForBooking({ status: "in_progress", disputeReportDeadlineAt: null })).toBe(true);
  });

  it("follows the deadline otherwise", () => {
    expect(canReportDisputeForBooking({ status: "completed", disputeReportDeadlineAt: future })).toBe(true);
    expect(canReportDisputeForBooking({ status: "completed", disputeReportDeadlineAt: past })).toBe(false);
    expect(canReportDisputeForBooking({ status: "completed" })).toBe(false);
    expect(canReportDisputeForBooking({ status: "pending", disputeReportDeadlineAt: null })).toBe(false);
  });

  it("includes the deadline instant", () => {
    expect(canReportDisputeForBooking({ status: "completed", disputeReportDeadlineAt: NOW.toISOString() })).toBe(true);
  });
});

describe("canMessageBookingParticipant", () => {
  it("is open before completion and while disputed", () => {
    for (const status of ["pending", "accepted", "in_progress", "disputed"]) {
      expect(canMessageBookingParticipant({ status })).toBe(true);
    }
  });

  it("follows the deadline after completion", () => {
    expect(canMessageBookingParticipant({ status: "completed", disputeReportDeadlineAt: future })).toBe(true);
    expect(canMessageBookingParticipant({ status: "payment_released", disputeReportDeadlineAt: past })).toBe(false);
    expect(canMessageBookingParticipant({ status: "cancelled" })).toBe(false);
  });
});
