import {
  apiDayToUi,
  draftFromApi,
  draftToApi,
  emptyWeek,
  isDirty,
  nextSlotTimes,
  normalizeTime,
  uiDayToApi,
  validateWeek,
  weekReducer,
  type ApiTimeSlot,
  type WeekDraft,
} from "@welpco/domain";

const MON = 0;
const TUE = 1;
const WED = 2;
const SUN = 6;

function slotsOf(week: WeekDraft, day: number) {
  return week.days[day]!.slots.map(({ start, end }) => ({ start, end }));
}

describe("day mapping", () => {
  it("maps Monday-first UI days to API 0 = Sunday and back", () => {
    expect(uiDayToApi(MON)).toBe(1);
    expect(uiDayToApi(SUN)).toBe(0);
    expect(apiDayToUi(0)).toBe(SUN);
    expect(apiDayToUi(1)).toBe(MON);
    expect(apiDayToUi(6)).toBe(5);
    for (let d = 0; d < 7; d++) expect(apiDayToUi(uiDayToApi(d))).toBe(d);
  });
});

describe("normalizeTime", () => {
  it("pads, strips seconds and keeps end of day", () => {
    expect(normalizeTime("9:00")).toBe("09:00");
    expect(normalizeTime("17:30:00")).toBe("17:30");
    expect(normalizeTime("24:00")).toBe("24:00");
    expect(normalizeTime("nope")).toBe("nope");
  });
});

describe("draftFromApi / draftToApi", () => {
  const api: ApiTimeSlot[] = [
    { dayOfWeek: 0, startTime: "10:00:00", endTime: "14:00:00" },
    { dayOfWeek: 1, startTime: "13:00", endTime: "17:00" },
    { dayOfWeek: 1, startTime: "08:00", endTime: "12:00" },
    { dayOfWeek: 9, startTime: "08:00", endTime: "12:00" },
  ];

  it("groups slots by Monday-first day, sorted by start, dropping bad days", () => {
    const week = draftFromApi(api);
    expect(slotsOf(week, MON)).toEqual([
      { start: "08:00", end: "12:00" },
      { start: "13:00", end: "17:00" },
    ]);
    expect(slotsOf(week, SUN)).toEqual([{ start: "10:00", end: "14:00" }]);
    expect(week.days.filter((d) => d.slots.length).length).toBe(2);
  });

  it("round-trips to the API shape ordered Sunday first", () => {
    expect(draftToApi(draftFromApi(api))).toEqual([
      { dayOfWeek: 0, startTime: "10:00", endTime: "14:00" },
      { dayOfWeek: 1, startTime: "08:00", endTime: "12:00" },
      { dayOfWeek: 1, startTime: "13:00", endTime: "17:00" },
    ]);
  });

  it("handles a missing schedule", () => {
    expect(draftToApi(draftFromApi(null))).toEqual([]);
  });
});

describe("weekReducer", () => {
  it("opens a day with 9–5, closes it, and restores the hours when reopened", () => {
    let week = weekReducer(emptyWeek(), { type: "toggleDay", day: TUE, open: true });
    expect(slotsOf(week, TUE)).toEqual([{ start: "09:00", end: "17:00" }]);
    week = weekReducer(week, { type: "setTime", day: TUE, key: week.days[TUE]!.slots[0]!.key, field: "end", value: "15:00" });
    week = weekReducer(week, { type: "toggleDay", day: TUE, open: false });
    expect(slotsOf(week, TUE)).toEqual([]);
    week = weekReducer(week, { type: "toggleDay", day: TUE, open: true });
    expect(slotsOf(week, TUE)).toEqual([{ start: "09:00", end: "15:00" }]);
  });

  it("adds a slot after the last one and removes by key", () => {
    let week = weekReducer(emptyWeek(), { type: "addSlot", day: WED });
    week = weekReducer(week, { type: "addSlot", day: WED });
    expect(slotsOf(week, WED)).toEqual([
      { start: "09:00", end: "17:00" },
      { start: "18:00", end: "20:00" },
    ]);
    const keys = week.days[WED]!.slots.map((s) => s.key);
    expect(new Set(keys).size).toBe(2);
    week = weekReducer(week, { type: "removeSlot", day: WED, key: keys[0]! });
    expect(slotsOf(week, WED)).toEqual([{ start: "18:00", end: "20:00" }]);
  });

  it("copies a day's hours to other days with fresh keys, skipping the source", () => {
    let week = draftFromApi([
      { dayOfWeek: 1, startTime: "08:00", endTime: "12:00" },
      { dayOfWeek: 1, startTime: "13:00", endTime: "17:00" },
      { dayOfWeek: 3, startTime: "06:00", endTime: "07:00" },
    ]);
    week = weekReducer(week, { type: "copyDay", from: MON, to: [MON, WED, SUN] });
    expect(slotsOf(week, WED)).toEqual(slotsOf(week, MON));
    expect(slotsOf(week, SUN)).toEqual(slotsOf(week, MON));
    expect(slotsOf(week, MON)).toHaveLength(2);
    const allKeys = week.days.flatMap((d) => d.slots.map((s) => s.key));
    expect(new Set(allKeys).size).toBe(allKeys.length);
  });

  it("resets to the saved schedule", () => {
    const week = weekReducer(emptyWeek(), { type: "reset", timeSlots: [{ dayOfWeek: 5, startTime: "09:00", endTime: "11:00" }] });
    expect(slotsOf(week, 4)).toEqual([{ start: "09:00", end: "11:00" }]);
  });
});

describe("nextSlotTimes", () => {
  it("falls back to 9–5 when nothing fits after the last slot", () => {
    expect(nextSlotTimes([])).toEqual({ start: "09:00", end: "17:00" });
    expect(nextSlotTimes([{ key: "a", start: "18:00", end: "23:00" }])).toEqual({ start: "09:00", end: "17:00" });
    expect(nextSlotTimes([{ key: "a", start: "09:00", end: "21:00" }])).toEqual({ start: "22:00", end: "23:45" });
  });
});

describe("validateWeek", () => {
  function weekWith(slots: [string, string][]): WeekDraft {
    const week = emptyWeek();
    week.days[MON]!.slots = slots.map(([start, end], i) => ({ key: `k${i}`, start, end }));
    return week;
  }

  it("accepts valid, touching slots", () => {
    expect(validateWeek(weekWith([["09:00", "12:00"], ["12:00", "17:00"]]))).toEqual({});
  });

  it("requires end after start", () => {
    expect(validateWeek(weekWith([["12:00", "12:00"]]))).toEqual({ k0: "endAfterStart" });
    expect(validateWeek(weekWith([["14:00", "09:00"]]))).toEqual({ k0: "endAfterStart" });
  });

  it("requires at least an hour", () => {
    expect(validateWeek(weekWith([["09:00", "09:45"]]))).toEqual({ k0: "tooShort" });
    expect(validateWeek(weekWith([["09:00", "10:00"]]))).toEqual({});
  });

  it("flags missing times", () => {
    expect(validateWeek(weekWith([["", "10:00"]]))).toEqual({ k0: "missing" });
  });

  it("flags overlapping slots on the same day only", () => {
    const week = weekWith([["13:00", "17:00"], ["09:00", "14:00"], ["18:00", "20:00"]]);
    week.days[TUE]!.slots = [{ key: "t0", start: "13:00", end: "17:00" }];
    expect(validateWeek(week)).toEqual({ k0: "overlap", k1: "overlap" });
  });
});

describe("isDirty", () => {
  const saved: ApiTimeSlot[] = [{ dayOfWeek: 1, startTime: "09:00:00", endTime: "17:00:00" }];

  it("is false for the saved schedule (ignoring format and order)", () => {
    expect(isDirty(draftFromApi(saved), saved)).toBe(false);
  });

  it("is true after an edit and false again once reverted", () => {
    let week = draftFromApi(saved);
    const key = week.days[MON]!.slots[0]!.key;
    week = weekReducer(week, { type: "setTime", day: MON, key, field: "end", value: "16:00" });
    expect(isDirty(week, saved)).toBe(true);
    week = weekReducer(week, { type: "setTime", day: MON, key, field: "end", value: "17:00" });
    expect(isDirty(week, saved)).toBe(false);
  });
});
