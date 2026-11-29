import { describe, expect, it } from "vitest";
import { isWithinWeeklyHours, weeklyHoursForDate, type WeeklyHoursDay } from "./weekly-hours";

const empty: WeeklyHoursDay = { slots: [] };
// Monday → Sunday
const schedule: WeeklyHoursDay[] = [
  { slots: [{ startTime: "09:00", endTime: "12:00" }, { startTime: "13:00", endTime: "17:00" }] },
  empty,
  empty,
  empty,
  { slots: [{ startTime: "08:00", endTime: "20:00" }] },
  empty,
  { slots: [{ startTime: "18:00", endTime: "00:00" }] },
];

describe("weeklyHoursForDate", () => {
  it("picks the weekday's slots (Monday-first)", () => {
    expect(weeklyHoursForDate(schedule, "2026-11-02")).toHaveLength(2); // Monday
    expect(weeklyHoursForDate(schedule, "2026-11-06")).toEqual([{ startTime: "08:00", endTime: "20:00" }]); // Friday
    expect(weeklyHoursForDate(schedule, "2026-11-03")).toEqual([]); // Tuesday
  });

  it("handles missing schedules and bad dates", () => {
    expect(weeklyHoursForDate(undefined, "2026-11-02")).toEqual([]);
    expect(weeklyHoursForDate([], "2026-11-02")).toEqual([]);
    expect(weeklyHoursForDate(schedule, "bad")).toEqual([]);
  });
});

describe("isWithinWeeklyHours", () => {
  it("requires the whole range inside one slot", () => {
    expect(isWithinWeeklyHours(schedule, "2026-11-02", "09:00", "12:00")).toBe(true);
    expect(isWithinWeeklyHours(schedule, "2026-11-02", "13:15", "16:00")).toBe(true);
    expect(isWithinWeeklyHours(schedule, "2026-11-02", "11:00", "14:00")).toBe(false); // spans the lunch gap
    expect(isWithinWeeklyHours(schedule, "2026-11-02", "08:45", "10:00")).toBe(false);
  });

  it("is false on days without hours or with invalid input", () => {
    expect(isWithinWeeklyHours(schedule, "2026-11-03", "09:00", "10:00")).toBe(false);
    expect(isWithinWeeklyHours(schedule, "2026-11-06", "10:00", "09:00")).toBe(false);
    expect(isWithinWeeklyHours(schedule, "2026-11-06", "x", "09:00")).toBe(false);
    expect(isWithinWeeklyHours(null, "2026-11-06", "09:00", "10:00")).toBe(false);
  });

  it("treats a 00:00 end as midnight", () => {
    expect(isWithinWeeklyHours(schedule, "2026-11-08", "19:00", "23:30")).toBe(true); // Sunday
  });
});
