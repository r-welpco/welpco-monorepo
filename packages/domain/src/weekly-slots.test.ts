import { describe, expect, it } from "vitest";
import { areWeeklySlotsValid, validateWeeklySlots } from "./weekly-slots";

const slot = (dayOfWeek: number, startTime: string, endTime: string) => ({ dayOfWeek, startTime, endTime });

describe("validateWeeklySlots", () => {
  it("accepts valid, touching and other-day slots", () => {
    const slots = [slot(1, "09:00", "12:00"), slot(1, "12:00", "17:00"), slot(2, "09:00", "12:00"), slot(0, "22:00", "24:00")];
    expect(validateWeeklySlots(slots)).toEqual([null, null, null, null]);
    expect(areWeeklySlotsValid(slots)).toBe(true);
    expect(validateWeeklySlots([])).toEqual([]);
  });

  it("flags end at or before start", () => {
    expect(validateWeeklySlots([slot(1, "12:00", "12:00"), slot(1, "15:00", "09:00")])).toEqual([
      { code: "end_not_after_start" },
      { code: "end_not_after_start" },
    ]);
  });

  it("flags slots shorter than 60 minutes and accepts exactly 60", () => {
    expect(validateWeeklySlots([slot(3, "09:00", "09:45"), slot(3, "10:00", "11:00")])).toEqual([
      { code: "too_short" },
      null,
    ]);
  });

  it("flags both slots of an overlapping pair on the same day", () => {
    expect(validateWeeklySlots([slot(1, "09:00", "12:00"), slot(2, "10:00", "13:00"), slot(1, "11:00", "14:00")])).toEqual([
      { code: "overlap", overlapsWith: 2 },
      null,
      { code: "overlap", overlapsWith: 0 },
    ]);
  });

  it("flags a slot contained in another and every slot of a chain", () => {
    expect(
      validateWeeklySlots([slot(5, "08:00", "18:00"), slot(5, "10:00", "11:00"), slot(5, "17:00", "19:00")]),
    ).toEqual([
      { code: "overlap", overlapsWith: 1 },
      { code: "overlap", overlapsWith: 0 },
      { code: "overlap", overlapsWith: 0 },
    ]);
  });

  it("doesn't report overlap against a slot that is already invalid", () => {
    expect(validateWeeklySlots([slot(1, "09:00", "12:00"), slot(1, "10:00", "10:30")])).toEqual([
      null,
      { code: "too_short" },
    ]);
  });

  it("flags bad days and bad times", () => {
    expect(
      validateWeeklySlots([slot(7, "09:00", "12:00"), slot(-1, "09:00", "12:00"), slot(1.5, "09:00", "12:00"), slot(1, "9am", "12:00"), slot(1, "09:00", "25:00")]),
    ).toEqual([
      { code: "invalid_day" },
      { code: "invalid_day" },
      { code: "invalid_day" },
      { code: "invalid_time" },
      { code: "invalid_time" },
    ]);
    expect(areWeeklySlotsValid([slot(1, "09:00", "09:30")])).toBe(false);
  });
});
