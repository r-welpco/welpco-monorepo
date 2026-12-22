import { describe, expect, it } from "vitest";
import { groupedHours } from "./grouped-hours";
import { gridBounds, gridClock, gridDate, gridInterval, gridRange } from "./weekly-grid";
import type { ApiTimeSlot } from "./week-draft";

const shift = (dayOfWeek: number, startTime = "08:00", endTime = "17:00") =>
  ({ dayOfWeek, startTime, endTime });
const saved = {
  revision: "v1", recurringPattern: "weekly", effectiveEndDate: new Date(2030, 10, 1),
  timeSlots: [shift(1), shift(2), shift(2, "18:00", "20:00"), shift(0, "22:05", "24:00")],
};
const editor = groupedHours(saved, null);

it("shows grid times on the reader's clock", () => {
  expect(["09:00", "12:30", "00:00", "24:00"].map((time) => gridClock(time, "en-CA")))
    .toEqual(["9\u00a0AM", "12:30\u00a0PM", "12\u00a0AM", "12\u00a0AM"]);
  expect(gridClock("09:00", "fr")).toBe("09:00");
});

describe("visual weekly calendar", () => {
  it("round-trips Monday through Sunday, odd minutes and end-of-day without UTC drift", () => {
    for (let d = 0; d < 7; d++) {
      const slot = shift(d, "21:05", "24:00");
      const { start, end } = gridRange(slot);
      expect(gridInterval(new Date(start.toISOString()), new Date(end.toISOString()))).toEqual(slot);
    }
    expect(gridInterval(gridDate(6, "23:00"))).toEqual(shift(0, "23:00", "24:00"));
    expect(gridInterval(gridDate(6, "23:15"))).toBeNull();
    expect(gridInterval(gridDate(1, "23:00"), gridDate(2, "00:15"))).toBeNull();
    expect(gridBounds([shift(1, "00:15", "01:30"), ...saved.timeSlots], false)).toEqual({ start: 0, end: 1440 });
  });

  it("edits just one weekday and keeps all unrelated hours, metadata and undo history", () => {
    const moved = shift(3, "09:15", "14:45");
    const result = editor.changeInterval(shift(2), moved);
    const changed = groupedHours(saved, result.draft);
    expect(changed.update).toEqual({ ...saved, timeSlots: [
      shift(0, "22:05", "24:00"), shift(1), shift(2, "18:00", "20:00"), moved,
    ] });
    const removed = changed.changeInterval(moved, null);
    expect(groupedHours(saved, removed.draft).intervals).not.toContainEqual(moved);
    expect(groupedHours(saved, removed.draft!.previous).update).toEqual(changed.update);
    expect(result.draft!.previous).toBeNull();
  });

  it("allows touching shifts, then regroups identical hours", () => {
    const added = editor.changeInterval(null, shift(4));
    const updated = groupedHours(saved, added.draft);
    expect(updated.groups.find((g) => g.startTime === "08:00")?.days).toEqual([1, 2, 4]);
    const gap = shift(2, "17:00", "18:00");
    expect(groupedHours(saved, updated.changeInterval(null, gap).draft).intervals).toContainEqual(gap);
  });

  it("rejects invalid edits, conflicts and missing originals without changing the draft", () => {
    const reject = (original: ApiTimeSlot | null, next: ApiTimeSlot | null, error: string) =>
      expect(editor.changeInterval(original, next)).toEqual({ error, draft: null });
    reject(null, shift(1), "overlap");
    reject(shift(2), shift(2, "08:00", "18:15"), "overlap");
    reject(shift(1), shift(3, "10:00", "10:30"), "too_short");
    reject(shift(4), null, "stale");
    expect(editor.update).toBeNull();
    const draft = editor.changeInterval(shift(1), null).draft;
    const stale = groupedHours({ ...saved, revision: "v2" }, draft);
    expect(stale.changeInterval(null, shift(5)).draft).toBeNull();
    expect(groupedHours({ ...saved, readOnly: true }, null).changeInterval(shift(1), null).draft).toBeNull();
  });
});
