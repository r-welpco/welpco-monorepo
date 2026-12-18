import { describe, expect, it } from "vitest";
import { googleCalendarUrl, visitCalendarEvent, visitCalendarFile } from "./visit-calendar";

const visit = {
  id: "4b643222-6b11-4775-bfbe-284543bbe353",
  status: "accepted",
  scheduledDate: "2026-12-23",
  scheduledStartTime: "10:00",
  scheduledEndTime: "11:00",
  timezoneName: "America/Toronto",
  seriesId: "private-series",
  address: "private address",
  notes: "private notes",
  customerFirstName: "private customer",
};

describe("add a visit to calendar", () => {
  it.each(["pending", "declined", "cancelled", "in_progress", "completed", "payment_released"])("hides %s visits", status => {
    expect(visitCalendarEvent({ ...visit, status }, "Care", 0)).toBeNull();
  });

  it("rejects started, invalid and incomplete visits", () => {
    expect(visitCalendarEvent(visit, "Care", Date.parse("2026-12-23T15:00Z"))).toBeNull();
    for (const change of [
      { scheduledDate: "2026-02-29" }, { scheduledStartTime: null }, { scheduledEndTime: "09:00" },
      { scheduledEndTime: "11:00no" }, { timezoneName: null }, { timezoneName: "Unknown" },
      { scheduledDate: "2027-03-14", scheduledStartTime: "02:30" }, { id: "bad\r\nUID:bad" },
    ]) expect(visitCalendarEvent({ ...visit, ...change }, "Care", 0)).toBeNull();
  });

  it("uses the service zone in summer and winter, including half-hour offsets", () => {
    const summer = visitCalendarEvent({ ...visit, scheduledDate: "2027-06-01" }, "Care", 0)!;
    expect(summer.startDate.toISOString()).toBe("2027-06-01T14:00:00.000Z");
    const east = visitCalendarEvent({ ...visit, timezoneName: "America/St_Johns" }, "Care", 0)!;
    expect(east.endDate.toISOString()).toBe("2026-12-23T14:30:00.000Z");
    const url = googleCalendarUrl(visitCalendarEvent(visit, "Care & Help", 0)!);
    expect(url).toContain("dates=20261223T150000Z/20261223T160000Z");
    expect(url).toContain("Care%20%26%20Help");
    expect(url).not.toContain("private");
    expect(url).not.toContain(visit.id);
  });

  it("exports one private event with a stable identifier and safe UTF-8 lines", () => {
    const service = "Aide, soin; \\ \r\nATTENDEE: " + "é🌿".repeat(30);
    const event = visitCalendarEvent(visit, service, 0)!;
    const file = visitCalendarFile(event, new Date(0));
    expect(file).toContain("UID:" + visit.id + "@welpco.com\r\n");
    expect(file).toContain("DTSTART:20261223T150000Z\r\nDTEND:20261223T160000Z");
    expect(file).toContain("CLASS:PRIVATE");
    expect(file).not.toMatch(/private|RRULE|\r\nATTENDEE/);
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(file.replace(/\r\n /g, "")).toContain("Aide\\, soin\\; \\\\ ATTENDEE: " + "é🌿".repeat(30));
    for (const line of file.split("\r\n")) expect(encodeURIComponent(line).replace(/%../g, ".").length).toBeLessThanOrEqual(75);
  });
});
