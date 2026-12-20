import { describe, expect, it } from "vitest";
import {
  draftFromApi, draftToApi, editWeek, groupWeeklySlots, isDirty, ungroupWeeklySlots, weeklyUpdate, weekVersion,
} from "./week-draft";

const slot = (dayOfWeek: number, startTime: string, endTime: string) => ({ dayOfWeek, startTime, endTime });
const saved = {
  timeSlots: [
    slot(1, "08:05", "12:15"), slot(1, "13:00", "17:45"), slot(2, "08:05", "12:15"),
    slot(0, "22:30", "24:00"), slot(2, "12:15", "13:30"),
  ],
  recurringPattern: "weekly",
  effectiveStartDate: new Date("2026-10-15"),
  effectiveEndDate: new Date("2027-01-01"),
  revision: "original",
};

describe("weekly hours preservation", () => {
  it("groups only identical intervals, retaining split days, touching slots, Sunday and midnight", () => {
    const week = draftFromApi(saved.timeSlots);
    const groups = groupWeeklySlots(draftToApi(week));
    expect(groups).toHaveLength(4);
    expect(groups.find((g) => g.startTime === "08:05")?.days).toEqual([1, 2]);
    expect(ungroupWeeklySlots(groups)).toEqual(draftToApi(week));
    expect(isDirty(week, saved.timeSlots)).toBe(false);
    expect(ungroupWeeklySlots(groupWeeklySlots([]))).toEqual([]);
  });

  it("never loses repeated or large input groups", () => {
    const slots = Array.from({ length: 105 }, (_, i) => slot(Math.floor(i / 15),
      String(i % 15).padStart(2, "0") + ":00", String(i % 15 + 1).padStart(2, "0") + ":00"));
    slots.push(slots[104]!);
    expect(ungroupWeeklySlots(groupWeeklySlots(slots))).toEqual(slots);
  });

  it("changes only the chosen day and submits the original bounds and revision", () => {
    const draft = editWeek(saved, null, [{ type: "toggleDay", day: 0, open: false }])!;
    expect(weeklyUpdate(saved, draft.week)).toEqual({
      ...saved, timeSlots: draftToApi(draftFromApi(saved.timeSlots.filter((s) => s.dayOfWeek !== 1))),
    });
    expect(editWeek(saved, draft, [{ type: "toggleDay", day: 0, open: true }])).toBeNull();
  });

  it("keeps the draft tied to the loaded week across background updates", () => {
    const draft = editWeek(saved, null, [{ type: "addSlot", day: 3 }])!;
    const external = { ...saved, revision: "other", timeSlots: [] };
    expect(draft.version).not.toBe(weekVersion(external));
    expect(editWeek(external, draft, [{ type: "addSlot", day: 4 }])?.version).toBe("original");
    expect(weekVersion({ ...saved, revision: undefined })).not.toEqual(weekVersion({
      ...saved, revision: undefined, effectiveEndDate: undefined,
    }));
  });
});
