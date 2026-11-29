import { describe, expect, it } from "vitest";
import { canCheckInNow, welperUpcomingJobs } from "./welper-jobs";

const now = new Date("2026-06-15T12:00:00Z");

describe("welperUpcomingJobs", () => {
  it("keeps accepted and in_progress jobs, in_progress first, then by scheduled start", () => {
    const jobs = [
      { id: "a-late", status: "accepted", scheduledDate: "2026-06-20", scheduledStartTime: "14:00:00" },
      { id: "pending", status: "pending", scheduledDate: "2026-06-16", scheduledStartTime: "09:00" },
      { id: "a-early", status: "accepted", scheduledDate: "2026-06-20", scheduledStartTime: "09:30" },
      { id: "ip", status: "in_progress", scheduledDate: "2026-06-15", scheduledStartTime: "10:00" },
      { id: "done", status: "completed", scheduledDate: "2026-06-01", scheduledStartTime: "10:00" },
      { id: "a-unscheduled", status: "accepted", scheduledDate: null, scheduledStartTime: null },
      { id: "a-past", status: "accepted", scheduledDate: "2026-06-10T00:00:00.000Z", scheduledStartTime: "08:00" },
    ];
    expect(welperUpcomingJobs(jobs, now).map((j) => j.id)).toEqual([
      "ip",
      "a-past", // late check-in is still possible, so it stays
      "a-early",
      "a-late",
      "a-unscheduled",
    ]);
  });

  it("orders several in_progress jobs by start too and doesn't mutate the input", () => {
    const jobs = [
      { id: "ip2", status: "in_progress", scheduledDate: "2026-06-15", scheduledStartTime: "13:00" },
      { id: "ip1", status: "in_progress", scheduledDate: "2026-06-15", scheduledStartTime: "08:00" },
    ];
    expect(welperUpcomingJobs(jobs, now).map((j) => j.id)).toEqual(["ip1", "ip2"]);
    expect(jobs.map((j) => j.id)).toEqual(["ip2", "ip1"]);
  });

  it("returns an empty list when nothing is open", () => {
    expect(welperUpcomingJobs([{ status: "pending" }, { status: "cancelled" }], now)).toEqual([]);
  });
});

describe("canCheckInNow", () => {
  it("is true once the check-in window opens for an accepted booking", () => {
    expect(canCheckInNow({ status: "accepted", checkInAvailableAt: "2026-06-15T12:00:00Z" }, now)).toBe(true);
    expect(canCheckInNow({ status: "accepted", checkInAvailableAt: "2026-06-15T11:00:00Z" }, now)).toBe(true);
  });

  it("is false before the window opens", () => {
    expect(canCheckInNow({ status: "accepted", checkInAvailableAt: "2026-06-15T12:00:01Z" }, now)).toBe(false);
  });

  it("is false for any other status, even inside the window", () => {
    for (const status of ["pending", "in_progress", "completed", "cancelled"]) {
      expect(
        canCheckInNow({ status, checkInAvailableAt: "2026-06-15T11:00:00Z", availableActions: ["check-in"] }, now),
      ).toBe(false);
    }
  });

  it("is false without a usable checkInAvailableAt", () => {
    expect(canCheckInNow({ status: "accepted" }, now)).toBe(false);
    expect(canCheckInNow({ status: "accepted", checkInAvailableAt: null }, now)).toBe(false);
    expect(canCheckInNow({ status: "accepted", checkInAvailableAt: "garbage" }, now)).toBe(false);
  });

  it("trusts the BFF check-in action like the web job page", () => {
    expect(
      canCheckInNow({ status: "accepted", checkInAvailableAt: "2026-06-16T00:00:00Z", availableActions: ["check-in"] }, now),
    ).toBe(true);
  });
});
