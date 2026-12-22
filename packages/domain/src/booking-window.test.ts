import { describe, expect, it } from "vitest";
import { openVisitSections, requestStarted, bookingWindowEnded, isServiceToday, upcomingAppointments } from "./booking-window";

const slot = {
  status: "accepted",
  scheduledDate: "2026-03-08",
  scheduledStartTime: "10:00",
  scheduledEndTime: "11:00:00",
  timezoneName: "America/Toronto",
};
const end = Date.parse("2026-03-08T15:00Z");

describe("customer schedule", () => {
  it.each(["pending", "accepted"])("keeps a %s slot until its local end on a DST transition day", (status) => {
    const booking = { ...slot, status };
    expect(bookingWindowEnded(booking, end - 1)).toBe(false);
    expect(bookingWindowEnded(booking, end)).toBe(true);
    expect(booking.status).toBe(status);
  });

  it("keeps incomplete schedules through local midnight and ignores invalid dates", () => {
    const noEnd = { ...slot, scheduledEndTime: null };
    const midnight = Date.parse("2026-03-09T04:00Z");
    expect(isServiceToday(noEnd, midnight - 1)).toBe(true);
    expect(bookingWindowEnded(noEnd, midnight - 1)).toBe(false);
    expect(bookingWindowEnded(noEnd, midnight)).toBe(true);
    expect(bookingWindowEnded({ ...slot, scheduledDate: "2026-02-30" }, end)).toBe(false);
  });

  it("closes a request to accepting from its start time, and only while it is pending", () => {
    const start = Date.parse("2026-03-08T14:00Z");
    const pending = { ...slot, status: "pending" };
    expect(requestStarted(pending, start - 1)).toBe(false);
    expect(requestStarted(pending, start)).toBe(true);
    expect(requestStarted(slot, start)).toBe(false);
    expect(requestStarted({ ...pending, scheduledDate: null }, start)).toBe(false);
  });

  it("prioritizes live work, then real start times across zones, excluding elapsed requests", () => {
    const live = { ...slot, status: "in_progress" };
    const west = { ...slot, timezoneName: "America/Vancouver" };
    const east = { ...slot, scheduledStartTime: "12:00", scheduledEndTime: "13:00" };
    expect(upcomingAppointments([slot, west, east, live], end)).toEqual([live, east, west]);
  });
});

it("keeps late live work first, retains unplaced requests and orders older visits newest first", () => {
  const live = { ...slot, status: "in_progress", scheduledDate: "2026-03-04" };
  const earlier = { ...slot, scheduledDate: "2026-03-06" };
  const future = { ...slot, scheduledDate: "2026-03-09" };
  const undated = { ...slot, status: "pending", scheduledDate: null };
  const rows = [undated, earlier, future, { ...slot, status: "cancelled" }, live, slot];
  expect(openVisitSections(rows, end)).toEqual({ live: [live], scheduled: [future, undated], earlier: [slot, earlier] });
  expect(rows[0]).toBe(undated);
});
