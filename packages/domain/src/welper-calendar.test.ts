import { describe, it, expect } from "vitest";
import { weekDates, calendarDays, checkTimeOff, spansSeveralDays } from "./welper-calendar";

const date = "2027-01-01";
const visit = { status: "accepted", scheduledDate: date, scheduledStartTime: "10:00:00", scheduledEndTime: "11:00:00" };
const breakTime = { date, available: false, startTime: "11:00", endTime: "12:00" };
describe("Welper calendar", () => {
  it("keeps a Monday through Sunday week over New Year and daylight saving", () => {
    expect(weekDates(date)[0]).toBe("2026-12-28");
    expect(weekDates("2027-03-14")[6]).toBe("2027-03-14");
  });

  it("sorts active visits, ignores cancelled jobs and marks inclusive vacations", () => {
    const request = { ...visit, status: "pending", scheduledStartTime: "08:00" };
    const vacation = { date: "2026-12-31", endDate: date, available: false };
    const [day, after] = calendarDays([date, "2027-01-02"], [visit, request, { ...visit, status: "cancelled" }], [vacation]);
    expect(day?.jobs).toEqual([request, visit]);
    expect(day?.conflicts).toBe(true);
    expect(after?.off).toEqual([]);
    expect(spansSeveralDays(vacation)).toBe(true);
  });

  it("distinguishes adjacent time, existing blocks and visit warnings", () => {
    const day = calendarDays([date], [visit], [breakTime])[0]!;
    expect(day.conflicts).toBe(false);
    expect(checkTimeOff(day, false, "10:30", "11:00")).toEqual({ invalid: false, duplicate: false, overlap: true });
    expect(checkTimeOff(day, false, "10:00", "10:00").invalid).toBe(true);
    expect(checkTimeOff(day, false, "12:00", "13:00").duplicate).toBe(false);
    expect(checkTimeOff(day, true, "", "").duplicate).toBe(true);
    expect(spansSeveralDays(breakTime)).toBe(false);
  });
});
