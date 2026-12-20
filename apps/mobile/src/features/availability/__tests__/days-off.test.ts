import { dayCount, holidayRows, toDateOnly, upcomingDaysOff, utcDate, validateDayOff } from "../days-off";

describe("toDateOnly", () => {
  it("keeps the calendar date from strings and rejects junk", () => {
    expect(toDateOnly("2026-12-25")).toBe("2026-12-25");
    expect(toDateOnly("2026-12-25T00:00:00.000Z")).toBe("2026-12-25");
    expect(toDateOnly("2026-02-30")).toBeNull();
    expect(toDateOnly(null)).toBeNull();
  });
});

describe("upcomingDaysOff", () => {
  const today = "2026-11-06";

  it("keeps unavailable days that end today or later, sorted, with ranges", () => {
    const result = upcomingDaysOff(
      [
        { id: "past", date: "2026-11-01", available: false },
        { id: "range", date: "2026-11-05", endDate: "2026-11-08", available: false, reason: " Trip " },
        { id: "open", date: "2026-11-20", available: true },
        { id: "single", date: "2026-11-10T00:00:00Z", available: false, reason: "" },
      ],
      today,
    );
    expect(result).toEqual([
      { id: "range", start: "2026-11-05", end: "2026-11-08", reason: "Trip" },
      { id: "single", start: "2026-11-10", end: "2026-11-10", reason: null },
    ]);
  });
});

describe("dayCount", () => {
  it("counts inclusive days", () => {
    expect(dayCount("2026-11-05", "2026-11-08")).toBe(4);
    expect(dayCount("2026-11-05", "2026-11-05")).toBe(1);
  });
});

describe("utcDate", () => {
  it("is midnight UTC of the calendar date", () => {
    expect(utcDate("2026-12-25").toISOString()).toBe("2026-12-25T00:00:00.000Z");
  });
});

describe("validateDayOff", () => {
  it("needs a date, an ordered range and a short reason", () => {
    expect(validateDayOff({ start: null, end: null, reason: "" }, false)).toEqual({ field: "start", code: "required" });
    expect(validateDayOff({ start: "2026-11-10", end: null, reason: "" }, true)).toEqual({ field: "end", code: "required" });
    expect(validateDayOff({ start: "2026-11-10", end: "2026-11-09", reason: "" }, true)).toEqual({
      field: "end",
      code: "endBeforeStart",
    });
    expect(validateDayOff({ start: "2026-11-10", end: null, reason: "x".repeat(201) }, false)).toEqual({
      field: "reason",
      code: "tooLong",
    });
    expect(validateDayOff({ start: "2026-11-10", end: "2026-11-10", reason: "ok" }, true)).toBeNull();
  });
});

describe("holidayRows", () => {
  it("recognizes a holiday inside a vacation without matching a partial day", () => {
    const holiday = { id: "h", name: "Holiday", date: "2026-12-25" };
    const leave = { id: "v", start: "2026-12-23", end: "2026-12-27", reason: null };
    expect(holidayRows([holiday], [leave], "2026-12-01")[0]?.dayOffId).toBe("v");
    expect(holidayRows([holiday], [{ ...leave, start: holiday.date, end: holiday.date,
      startTime: "10:00", endTime: "11:00" }], "2026-12-01")[0]?.dayOffId).toBeNull();
  });

  it("lists upcoming holidays once, matched to existing days off", () => {
    const rows = holidayRows(
      [
        { id: "h1", name: "Christmas Day", date: "2026-12-25" },
        { id: "h1b", name: "Christmas Day", date: "2026-12-25T00:00:00Z" },
        { id: "h0", name: "Canada Day", date: "2026-07-01" },
        { id: "h2", name: "Boxing Day", date: "2026-12-26" },
      ],
      [{ id: "d1", start: "2026-12-26", end: "2026-12-26", reason: "Boxing Day" }],
      "2026-11-06",
    );
    expect(rows).toEqual([
      { id: "h1", name: "Christmas Day", date: "2026-12-25", end: "2026-12-25", dayOffId: null },
      { id: "h2", name: "Boxing Day", date: "2026-12-26", end: "2026-12-26", dayOffId: "d1" },
    ]);
  });
});
