import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeCustomerStatsFromBookings,
  computeWelperStatsFromBookings,
  countPendingForWelper,
  countUpcomingBookings,
} from "./booking-dashboard-stats";

describe("countUpcomingBookings", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0)); // local noon, 15 June 2026
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts future and same-day bookings that aren't cancelled or declined", () => {
    expect(
      countUpcomingBookings([
        { status: "accepted", scheduledDate: "2026-06-15" }, // today counts until 23:59:59
        { status: "pending", scheduledDate: "2026-06-20" },
        { status: "accepted", scheduledDate: "2026-06-14" }, // past
        { status: "cancelled", scheduledDate: "2026-06-20" },
        { status: "declined", scheduledDate: "2026-06-20" },
        { status: "pending", scheduledDate: null },
        { status: "pending" },
        { status: "pending", scheduledDate: "not-a-date" },
      ]),
    ).toBe(2);
  });

  it("compares full ISO timestamps as instants", () => {
    const later = new Date(2026, 5, 15, 13, 0, 0).toISOString();
    const earlier = new Date(2026, 5, 15, 11, 0, 0).toISOString();
    expect(
      countUpcomingBookings([
        { status: "accepted", scheduledDate: later },
        { status: "accepted", scheduledDate: earlier },
      ]),
    ).toBe(1);
  });
});

describe("countPendingForWelper", () => {
  it("counts pending bookings only", () => {
    expect(
      countPendingForWelper([{ status: "pending" }, { status: "accepted" }, { status: "pending" }]),
    ).toBe(2);
    expect(countPendingForWelper([])).toBe(0);
  });
});

describe("computeWelperStatsFromBookings", () => {
  const labels = { activeJobs: "Active", totalEarnings: "Earnings", completedJobs: "Done" };

  it("counts active and completed jobs and sums completed earnings", () => {
    expect(
      computeWelperStatsFromBookings(
        [
          { status: "pending" },
          { status: "accepted" },
          { status: "in_progress" },
          { status: "completed", welperEarningsCents: 4500 },
          { status: "payment_released", welperEarningsCents: 1234 },
          { status: "completed", welperEarningsCents: null },
          { status: "accepted", welperEarningsCents: 9999 }, // not completed: not counted
          { status: "cancelled" },
        ],
        labels,
      ),
    ).toEqual([
      { title: "Active", value: 4 },
      { title: "Earnings", value: "$57.34" },
      { title: "Done", value: 3 },
    ]);
  });

  it("shows $0.00 with no earnings", () => {
    expect(computeWelperStatsFromBookings([], labels)[1]).toEqual({ title: "Earnings", value: "$0.00" });
  });
});

describe("computeCustomerStatsFromBookings", () => {
  it("counts active and completed bookings and passes the favourites count through", () => {
    expect(
      computeCustomerStatsFromBookings(
        [{ status: "pending" }, { status: "completed" }, { status: "payment_released" }, { status: "declined" }],
        3,
        { activeBookings: "Active", bookingsCompleted: "Completed", favoriteWelpers: "Favourites" },
      ),
    ).toEqual([
      { title: "Active", value: 1 },
      { title: "Completed", value: 2 },
      { title: "Favourites", value: 3 },
    ]);
  });
});
