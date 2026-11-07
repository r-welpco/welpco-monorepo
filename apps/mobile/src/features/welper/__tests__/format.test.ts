import { availableDaysSummary, formatCadWhole, lowestRate, relativeUnit, weekdayNames } from "../format";

describe("weekdayNames", () => {
  it("is Monday-first", () => {
    expect(weekdayNames("en-CA", "long")[0]).toBe("Monday");
    expect(weekdayNames("en-CA", "long")[6]).toBe("Sunday");
  });
});

describe("availableDaysSummary", () => {
  it("says every day when all seven are on", () => {
    expect(availableDaysSummary(new Array(7).fill(true), "en-CA", "Every day")).toBe("Every day");
  });

  it("lists the days that are on", () => {
    const days = [true, false, true, false, true, false, false];
    expect(availableDaysSummary(days, "en-CA", "Every day")).toBe("Mon, Wed, Fri");
  });

  it("is null when no day is on", () => {
    expect(availableDaysSummary(new Array(7).fill(false), "en-CA", "Every day")).toBeNull();
    expect(availableDaysSummary(undefined, "en-CA", "Every day")).toBeNull();
  });
});

describe("relativeUnit", () => {
  const now = new Date(2026, 10, 6);
  it.each([
    [new Date(2026, 10, 6), { value: -0, unit: "day" }],
    [new Date(2026, 10, 3), { value: -3, unit: "day" }],
    [new Date(2026, 9, 23), { value: -2, unit: "week" }],
    [new Date(2026, 6, 1), { value: -4, unit: "month" }],
    [new Date(2024, 10, 1), { value: -2, unit: "year" }],
  ])("%p", (date, expected) => {
    expect(relativeUnit(date, now)).toEqual(expected);
  });
});

describe("lowestRate", () => {
  it("returns the cheapest positive rate", () => {
    expect(lowestRate([{ hourlyRate: 45 }, { hourlyRate: 31.25 }, { hourlyRate: 0 }])).toBe(31.25);
    expect(lowestRate([])).toBeNull();
  });
});

describe("formatCadWhole", () => {
  it("drops cents", () => {
    expect(formatCadWhole(30, "en")).toBe("$30");
    expect(formatCadWhole(30, "fr").replace(/\s/g, " ")).toBe("30 $");
  });
});
