import { describe, expect, it } from "vitest";
import { mondayFirstWeekday, parseDateOnly, toLocalDateIso, todayLocalIso } from "./date-only";

describe("parseDateOnly", () => {
  it("returns a local date at noon", () => {
    const d = parseDateOnly("2026-11-06")!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 10, 6, 12, 0]);
    expect(toLocalDateIso(d)).toBe("2026-11-06");
  });

  it("rejects malformed and impossible dates", () => {
    for (const v of ["2026-02-30", "2026-13-01", "06/11/2026", "2026-1-1", "", null, undefined]) {
      expect(parseDateOnly(v)).toBeNull();
    }
    expect(parseDateOnly("2028-02-29")).not.toBeNull();
  });
});

describe("todayLocalIso", () => {
  it("uses local calendar fields, not UTC", () => {
    // 23:30 local on Nov 6: UTC may already be Nov 7 east of UTC-0, but local stays Nov 6.
    expect(todayLocalIso(new Date(2026, 10, 6, 23, 30))).toBe("2026-11-06");
    expect(todayLocalIso(new Date(2026, 0, 1, 0, 5))).toBe("2026-01-01");
  });

  it("defaults to now", () => {
    expect(todayLocalIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("mondayFirstWeekday", () => {
  it("maps Monday → 0 and Sunday → 6", () => {
    expect(mondayFirstWeekday("2026-11-02")).toBe(0); // Monday
    expect(mondayFirstWeekday("2026-11-06")).toBe(4); // Friday
    expect(mondayFirstWeekday("2026-11-08")).toBe(6); // Sunday
    expect(mondayFirstWeekday("nope")).toBeNull();
  });
});
