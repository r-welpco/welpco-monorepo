import { describe, expect, it } from "vitest";
import { addMinutes, fromMinutes, minutesBetween, snapToStep, toMinutes } from "./time";

describe("toMinutes", () => {
  it("parses HH:mm", () => {
    expect(toMinutes("00:00")).toBe(0);
    expect(toMinutes("09:30")).toBe(570);
    expect(toMinutes("9:30")).toBe(570);
    expect(toMinutes("23:59")).toBe(1439);
    expect(toMinutes("24:00")).toBe(1440);
    expect(toMinutes("09:30:00")).toBe(570);
  });

  it("rejects invalid values", () => {
    for (const v of ["", "24:01", "25:00", "12:60", "noon", "1230", null, undefined]) {
      expect(toMinutes(v)).toBeNull();
    }
  });
});

describe("fromMinutes", () => {
  it("formats and wraps", () => {
    expect(fromMinutes(570)).toBe("09:30");
    expect(fromMinutes(0)).toBe("00:00");
    expect(fromMinutes(1440)).toBe("00:00");
    expect(fromMinutes(1500)).toBe("01:00");
    expect(fromMinutes(-30)).toBe("23:30");
  });
});

describe("addMinutes / minutesBetween", () => {
  it("adds minutes", () => {
    expect(addMinutes("09:00", 90)).toBe("10:30");
    expect(addMinutes("23:30", 60)).toBe("00:30");
    expect(addMinutes("bad", 15)).toBeNull();
  });

  it("measures the gap", () => {
    expect(minutesBetween("09:00", "17:15")).toBe(495);
    expect(minutesBetween("10:00", "09:00")).toBe(-60);
    expect(minutesBetween("10:00", "x")).toBeNull();
  });
});

describe("snapToStep", () => {
  it("rounds to the nearest step", () => {
    expect(snapToStep(7)).toBe(0);
    expect(snapToStep(8)).toBe(15);
    expect(snapToStep(570)).toBe(570);
    expect(snapToStep(44, 30)).toBe(30);
    expect(snapToStep(46, 30)).toBe(60);
  });
});
