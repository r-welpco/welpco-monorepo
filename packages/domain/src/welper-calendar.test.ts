import { describe, it, expect } from "vitest";
import { narrowsHours, weeklyVisitImpact, reviewTimeOff, timeOffAction, weekDates, calendarDays, previewWeek, previewPage, checkTimeOff, spansSeveralDays } from "./welper-calendar";

const date = "2027-01-01";
const visit = { status: "accepted", scheduledDate: date, scheduledStartTime: "10:00:00", scheduledEndTime: "11:00:00" };
const breakTime = { date, available: false, startTime: "11:00", endTime: "12:00" };
describe("Welper calendar", () => {
  it("keeps a Monday through Sunday week over New Year and daylight saving", () => {
    expect(weekDates(date)[0]).toBe("2026-12-28");
    expect(weekDates("2027-03-14")[6]).toBe("2027-03-14");
  });

  it("sorts active visits, ignores cancelled jobs and marks inclusive vacations", () => {
    const request = { ...visit, status: "pending", scheduledStartTime: "08:00" };
    const vacation = { date: "2026-12-31", endDate: date, available: false };
    const [day, after] = calendarDays([date, "2027-01-02"], [visit, request, { ...visit, status: "cancelled" }], [vacation]);
    expect(day?.jobs).toEqual([request, visit]);
    expect(day?.conflicts).toBe(true);
    expect(after?.off).toEqual([]);
    expect(spansSeveralDays(vacation)).toBe(true);
  });

  it("distinguishes adjacent time, existing blocks and visit warnings", () => {
    const day = calendarDays([date], [visit], [breakTime])[0]!;
    expect(day.conflicts).toBe(false);
    expect(checkTimeOff(day, false, "10:30", "11:00")).toEqual({ invalid: false, duplicate: false, overlap: true });
    expect(checkTimeOff(day, false, "10:00", "10:00").invalid).toBe(true);
    expect(checkTimeOff(day, false, "12:00", "13:00").duplicate).toBe(false);
    expect(checkTimeOff(day, true, "", "").duplicate).toBe(true);
    expect(spansSeveralDays(breakTime)).toBe(false);
  });
});

describe("availability preview", () => {
  const schedule = { id: "w", timeSlots: [], recurringPattern: "weekly" };
  const shift = { dayOfWeek: 5, startTime: "08:00", endTime: "16:00" };
  const job = { ...visit, welperId: "w" };
  const off = { ...breakTime, calendarId: "w" };
  const dates = weekDates(date);

  it("warns about newly affected visits even in later weeks, without counting old conflicts", () => {
    const saved = { ...schedule, timeSlots: [shift] };
    const later = { ...job, scheduledDate: "2027-01-15", status: "pending" };
    const jobs = [job, later, { ...job, welperId: "other" }, { ...job, scheduledDate: "2027-01-02" },
      { ...job, status: "cancelled" }, { ...job, scheduledEndTime: null }];
    expect(narrowsHours(saved, [{ ...shift, startTime: "07:00" }])).toBe(false);
    expect(narrowsHours(saved, [])).toBe(true);
    expect(weeklyVisitImpact(saved, [], jobs)).toBe(2);
    expect(weeklyVisitImpact({ ...saved, effectiveEndDate: new Date(date) }, [], jobs)).toBe(1);
    expect(weeklyVisitImpact(saved, [{ ...shift, startTime: "10:00", endTime: "11:00" }], jobs)).toBe(0);
    expect(weeklyVisitImpact(saved, [{ ...shift, endTime: "10:30" }, { ...shift, startTime: "12:00" }], jobs)).toBe(2);
  });

  it("protects flexible availability when setting first hours or clearing the last ones", () => {
    const flexible = { ...schedule, flexibleWithoutHours: true };
    const otherDay = { ...shift, dayOfWeek: 0 };
    expect(narrowsHours(flexible, [otherDay])).toBe(true);
    expect(weeklyVisitImpact(flexible, [otherDay], [job])).toBe(1);
    expect(narrowsHours({ ...flexible, timeSlots: [shift] }, [])).toBe(false);
    expect(weeklyVisitImpact({ ...flexible, timeSlots: [shift] }, [], [job])).toBe(0);
  });

  it("links only the appointment to its booking even if it overlaps a day off", () => {
    const plan = previewWeek(dates, [shift], schedule, [{ ...job, id: "visit" }],
      [{ id: "break", calendarId: "w", date, available: false }]);
    expect(plan.blocks.find(b => b.kind === "booked")?.bookingId).toBe("visit");
    expect(plan.blocks.find(b => b.kind === "off")?.bookingId).toBeUndefined();
  });

  it("keeps the dated visit when a draft removes that weekday and never modifies the inputs", () => {
    const hours = Object.freeze(shift);
    const before = previewWeek(dates, [hours], schedule, [Object.freeze(job)], []);
    expect(before.blocks.filter(b => b.kind === "working").map(b => [b.startTime, b.endTime]))
      .toEqual([["08:00", "10:00"], ["11:00", "16:00"]]);
    const after = previewWeek(dates, [], schedule, [job], []);
    expect(after.outside).toBe(date);
    expect(after.blocks).toMatchObject([{ kind: "booked", startTime: "10:00", endTime: "11:00" }]);
    expect(previewWeek(dates, [], { ...schedule, flexibleWithoutHours: true }, [job], []).outside).toBeUndefined();
  });

  it("shows pending visits, exclusive boundaries and overlapping time off without double counting", () => {
    const plan = previewWeek(dates, [shift], schedule, [{ ...job, status: "pending" }],
      [off, { ...off, startTime: "09:00", endTime: "10:30" }]);
    expect(plan.conflict).toBe(date);
    expect(plan.blocks.filter(b => b.kind === "pending")).toHaveLength(1);
    expect(plan.blocks.filter(b => b.kind === "working").map(b => [b.startTime, b.endTime]))
      .toEqual([["08:00", "09:00"], ["12:00", "16:00"]]);
    expect(previewWeek(dates, [shift], schedule, [job], [off]).conflict).toBeUndefined();
  });

  it("keeps whole days off inclusive across a year boundary without hiding visits", () => {
    const leave = { calendarId: "w", available: false, date: new Date("2026-12-31"), endDate: new Date(date) };
    const plan = previewWeek(dates, [shift], schedule, [{ ...job, status: "in_progress" }], [leave]);
    expect(plan.blocks.map(b => b.kind)).toEqual(["off", "off", "booked"]);
    expect(plan.blocks[0]?.untimed).toBe(true);
    expect(plan.bounds).toEqual({ start: 420, end: 1200 });
    expect(previewWeek(dates, [], schedule, [], [leave], true).blocks[0]?.endTime).toBe("24:00");
  });

  it("ignores other accounts, cancelled visits, other weeks and expired hours", () => {
    const plan = previewWeek(dates, [shift], { ...schedule, effectiveEndDate: new Date("2026-12-31") },
      [{ ...job, welperId: "other" }, { ...job, status: "cancelled" }, { ...job, scheduledDate: "2027-01-08" }],
      [{ ...off, calendarId: "other" }, { ...off, available: true }]);
    expect(plan.blocks).toEqual([]);
  });

  it("includes late visits on the Sunday of a daylight saving change", () => {
    const sunday = "2027-03-14";
    expect(previewPage(sunday)).toBe(2);
    const plan = previewWeek(weekDates(sunday), [], schedule, [
      { ...job, scheduledDate: sunday, scheduledStartTime: "22:30", scheduledEndTime: "23:45" },
    ], []);
    expect(plan.blocks[0]).toMatchObject({ dayOfWeek: 0, date: sunday, startTime: "22:30", endTime: "23:45" });
    expect(plan.bounds.end).toBe(1440);
  });
});

describe("dated time off", () => {
  const working = { date, dayOfWeek: 5, startTime: "08:00", endTime: "10:00", kind: "working" as const };
  const owner = { ...visit, welperId: "w" };
  const existing = { ...breakTime, calendarId: "w" };

  it("prefills just the free interval and never edits an appointment or a past day", () => {
    expect(timeOffAction(working, date)).toEqual({ date, startTime: "08:00", endTime: "10:00" });
    expect(timeOffAction(working, "2027-01-02")).toBeNull();
    for (const kind of ["pending", "booked", "off"] as const) {
      expect(timeOffAction({ ...working, kind }, date)).toBeNull();
    }
    expect(timeOffAction({ ...working, endTime: "24:00" }, date)).toMatchObject({ endTime: "" });
  });

  it("keeps one removal target across all days of a saved vacation", () => {
    const vacation = { id: "vacation", calendarId: "w", date, endDate: "2027-01-03", available: false };
    const { blocks } = previewWeek(weekDates(date), [], { id: "w", recurringPattern: "weekly", timeSlots: [] }, [], [vacation]);
    expect(blocks).toHaveLength(3);
    for (const block of blocks) expect(timeOffAction(block, date)).toEqual({ removeId: "vacation" });
  });

  it("checks inclusive dates and active visits for this Welper only", () => {
    const range = { date: "2026-12-30", endDate: date };
    for (const status of ["pending", "accepted", "in_progress"]) {
      expect(reviewTimeOff(range, range.date, "w", [{ ...owner, status }], [existing]))
        .toMatchObject({ invalid: false, overlap: true, duplicate: true });
    }
    expect(reviewTimeOff(range, range.date, "w", [{ ...owner, status: "cancelled" }, { ...owner, welperId: "other" }],
      [{ ...existing, available: true }, { ...existing, calendarId: "other" }]))
      .toMatchObject({ overlap: false, duplicate: false });
    expect(reviewTimeOff(working, date, "w", [owner], [existing])).toMatchObject({ overlap: false, duplicate: false });
    expect(reviewTimeOff({ ...working, endTime: "11:00" }, date, "w", [owner], [existing]))
      .toMatchObject({ overlap: true, duplicate: false });
  });

  it("rejects past dates, reversed ranges, incomplete times and unsupported overnight blocks", () => {
    for (const draft of [{ date: "2026-12-31" }, { date, endDate: "2026-12-31" }, { date, startTime: "08:00" },
      { ...working, endDate: "2027-01-02" }, { ...working, endTime: "24:00" }, { ...working, endTime: "07:00" }]) {
      expect(reviewTimeOff(draft, date, "w", [], []).invalid).toBe(true);
    }
  });
});
