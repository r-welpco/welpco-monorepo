import { describe, expect, it } from "vitest";
import { groupedHours, hoursLabel, selectedPreset, toggleWeekday, WEEK_PRESETS } from "./grouped-hours";
import type { SavedWeek } from "./week-draft";

const slot = (dayOfWeek: number, startTime = "08:00", endTime = "17:00") =>
  ({ dayOfWeek, startTime, endTime });
const empty: SavedWeek = { revision: "v1", timeSlots: [], recurringPattern: "weekly" };
const saved = { ...empty, timeSlots: WEEK_PRESETS.weekdays.map((d) => slot(d)) };

describe("grouped weekly hours", () => {
  it("keeps an empty or flexible week empty until a Welper adds hours", () => {
    const start = groupedHours(empty, null);
    expect(start.groups).toEqual([]);
    expect(start.update).toBeNull();
    const first = groupedHours(empty, start.add());
    expect(first.minutes).toBe(40 * 60);
    expect(first.update?.timeSlots).toEqual(WEEK_PRESETS.weekdays.map((d) => slot(d, "09:00")));
    expect(groupedHours(empty, first.remove(0)).update).toBeNull();
  });

  it("suggests a second shift after a break without opening unrelated days", () => {
    const morning = { ...empty, timeSlots: [slot(1, "08:00", "12:00"), slot(3, "08:00", "12:00")] };
    const editor = groupedHours(morning, null);
    expect(editor.edit(0, { days: [3, 1] })).toBeNull();
    const split = groupedHours(morning, editor.add());
    expect(split.groups[1]).toEqual({ days: [1, 3], startTime: "13:00", endTime: "17:00" });
    expect(split.minutes).toBe(16 * 60);
    expect(groupedHours(morning, split.add()).update).toBeNull();
  });

  it("edits one interval without dropping other shifts, effective dates or midnight", () => {
    const existing = {
      ...empty, effectiveEndDate: new Date("2030-01-31"),
      timeSlots: [slot(1, "08:05", "12:00"), slot(1, "13:00"), slot(2, "08:05", "12:00"), slot(0, "22:00", "24:00")],
    };
    const editor = groupedHours(existing, null);
    const i = editor.groups.findIndex((g) => g.days.length === 2);
    const changed = groupedHours(existing, editor.edit(i, { days: [2, 3], endTime: "11:45" }));
    expect(changed.update).toEqual({ ...existing, timeSlots: [
      slot(0, "22:00", "24:00"), slot(1, "13:00"), slot(2, "08:05", "11:45"), slot(3, "08:05", "11:45"),
    ] });
    expect(changed.days).toBe(4);
    expect(hoursLabel(changed.minutes)).toBe("13 h 20 min");
  });

  it("includes Sunday once, counts distinct days and merges matching hours only after saving", () => {
    expect(toggleWeekday([1, 2, 3, 4, 5, 6], 0)).toEqual(WEEK_PRESETS.everyDay);
    expect(selectedPreset([0, 6])).toBe("weekends");
    const next = groupedHours(saved, groupedHours(saved, null).add());
    expect(next.groups[1]?.days).toEqual([6, 0]);
    const same = groupedHours(saved, next.edit(1, { startTime: "08:00" }));
    expect(same.groups).toHaveLength(2);
    expect(same.days).toBe(7);
    expect(groupedHours(same.update!, null).groups).toHaveLength(1);
    const split = groupedHours(saved, next.edit(1, { days: [1, 2], startTime: "17:00", endTime: "19:00" }));
    expect(split.days).toBe(5);
    expect(split.minutes).toBe(49 * 60);
  });

  it("points to an overlapping day, allows adjacent shifts, and undoes removal", () => {
    const first = groupedHours(saved, null);
    const added = first.add()!;
    const overlap = groupedHours(saved, groupedHours(saved, added).edit(1, { days: [0, 1] }));
    expect(overlap.errors).toEqual([{ code: "overlap", day: 1 }, { code: "overlap", day: 1 }]);
    expect(overlap.update).toBeNull();
    const removed = overlap.remove(1)!;
    expect(groupedHours(saved, removed).dirty).toBe(false);
    expect(groupedHours(saved, removed.previous).groups).toEqual(overlap.groups);
    expect(groupedHours(saved, first.remove(0)).update?.timeSlots).toEqual([]);
  });

  it("never saves invalid, stale, read-only or unloaded hours", () => {
    const first = groupedHours(saved, null);
    for (const patch of [{ days: [] }, { startTime: "" }, { endTime: "08:30" }, { startTime: "19:00" }]) {
      const editor = groupedHours(saved, first.edit(0, patch));
      expect(editor.valid).toBe(false);
      expect(editor.update).toBeNull();
    }
    const draft = first.edit(0, { days: [1] });
    const stale = groupedHours({ ...saved, revision: "v2" }, draft);
    expect(stale.stale).toBe(true);
    expect(stale.groups[0]?.days).toEqual([1]);
    expect(stale.update).toBeNull();
    expect(groupedHours({ ...saved, readOnly: true }, draft).update).toBeNull();
    expect(groupedHours(undefined, draft).update).toBeNull();
  });
});
