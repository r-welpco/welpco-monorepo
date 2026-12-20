import { fromMinutes, toMinutes } from "./time";
import { gridBounds } from "./weekly-grid";
import { uiDayToApi, type ApiTimeSlot, type SavedWeek } from "./week-draft";
import { mondayFirstWeekday, parseDateOnly, toLocalDateIso } from "./date-only";

type Visit = {
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  status: string;
};

type Block = {
  date: Date | string;
  endDate?: Date | string;
  startTime?: string;
  endTime?: string;
  available: boolean;
};

function iso(value: Date | string) {
  return (typeof value === "string" ? value : value.toISOString()).slice(0, 10);
}

export function moveDay(day: string, count: number) {
  const date = parseDateOnly(day)!;
  date.setDate(date.getDate() + count);
  return toLocalDateIso(date);
}

export function weekDates(selected: string) {
  const offset = mondayFirstWeekday(selected) ?? 0;
  return Array.from({ length: 7 }, (_, i) => moveDay(selected, i - offset));
}

export function calendarDays<V extends Visit, B extends Block>(
  dates: string[], visits: V[], blocks: B[],
) {
  return dates.map((date) => {
    const jobs = visits.filter((job) => job.scheduledDate === date &&
      ["accepted", "pending", "in_progress"].includes(job.status))
      .sort((a, b) => (a.scheduledStartTime ?? "").localeCompare(b.scheduledStartTime ?? ""));
    const off = blocks.filter((block) => !block.available && iso(block.date) <= date &&
      iso(block.endDate ?? block.date) >= date)
      .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
    const conflicts = jobs.some((job) => off.some((block) => overlapsVisit(job, block.startTime, block.endTime)));
    return { date, jobs, off, conflicts };
  });
}

export function overlapsVisit(job: Visit, start?: string, end?: string) {
  return !start || !end || !job.scheduledStartTime || !job.scheduledEndTime ||
    (job.scheduledStartTime.slice(0, 5) < end && job.scheduledEndTime.slice(0, 5) > start);
}

export function spansSeveralDays(block: Block) {
  return !!block.endDate && iso(block.endDate) !== iso(block.date);
}

export function checkTimeOff(day: { jobs: Visit[]; off: Block[] }, all: boolean, start: string, end: string) {
  const invalid = !all && (!start || !end || start >= end);
  const duplicate = day.off.some((block) => all || !block.startTime || !block.endTime ||
    (block.startTime.slice(0, 5) < end && block.endTime.slice(0, 5) > start));
  const overlap = day.jobs.some((job) => all || overlapsVisit(job, start, end));
  return { invalid, duplicate, overlap };
}

/** Three-day pages start Monday, Wednesday and Friday. */
export function previewPage(today: string) {
  return Math.min(2, Math.floor((mondayFirstWeekday(today) ?? 0) / 2));
}

export type PreviewBlock = ApiTimeSlot & {
  kind: "working" | "booked" | "pending" | "off";
  date: string;
  untimed?: boolean;
  outside?: boolean;
  name?: string | null;
  exceptionId?: string;
  bookingId?: string;
};

export type TimeOffDraft = {
  date?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  reason?: string;
};

export type TimeOffAction = TimeOffDraft | { removeId: string };

/** A preview fragment is never itself a saved exception. Remove only by source ID. */
export function timeOffAction(block: PreviewBlock, today: string): TimeOffAction | null {
  if (block.date < today) return null;
  if (block.kind === "off" && block.exceptionId) return { removeId: block.exceptionId };
  if (block.kind !== "working") return null;
  // Exception times stop at 23:59. Never turn an unsupported midnight end into a full day.
  return { date: block.date, startTime: block.startTime, endTime: block.endTime === "24:00" ? "" : block.endTime };
}

/** Review the inclusive range without expanding a long vacation into individual dates. */
export function reviewTimeOff(
  draft: TimeOffDraft, today: string, calendarId: string,
  visits: (Visit & { welperId: string })[], exceptions: (Block & { calendarId: string })[],
) {
  const { date = "", endDate = date, startTime, endTime } = draft;
  const partial = startTime !== undefined || endTime !== undefined;
  const invalidDate = !parseDateOnly(date) || !parseDateOnly(endDate) || date < today || endDate < date;
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const invalidTime = partial && (date !== endDate || !clock.test(startTime ?? "") || !clock.test(endTime ?? ""));
  const off = exceptions.filter(b => b.calendarId === calendarId && !b.available &&
    iso(b.date) <= endDate && iso(b.endDate ?? b.date) >= date);
  const jobs = visits.filter(v => v.welperId === calendarId && v.scheduledDate &&
    v.scheduledDate >= date && v.scheduledDate <= endDate &&
    ["accepted", "pending", "in_progress"].includes(v.status));
  const check = checkTimeOff({ jobs, off }, !partial, startTime ?? "", endTime ?? "");
  return { ...check, invalidDate, invalid: invalidDate || invalidTime || check.invalid };
}

type WelperSchedule = SavedWeek & { id: string; flexibleWithoutHours?: boolean };

function covers(hours: ApiTimeSlot[], slot: ApiTimeSlot) {
  return hours.some(s => s.dayOfWeek === slot.dayOfWeek &&
    s.startTime <= slot.startTime && slot.endTime <= s.endTime);
}

/** Adding hours cannot displace a visit. Flexible Welpers are open until they set their first hours. */
export function narrowsHours(saved: WelperSchedule, next: ApiTimeSlot[]) {
  if (saved.flexibleWithoutHours && !next.length) return false;
  if (saved.flexibleWithoutHours && !saved.timeSlots.length) return true;
  return saved.timeSlots.some(s => !covers(next, s));
}

/** Count only timed visits newly outside the draft, including weeks beyond the visible calendar. */
export function weeklyVisitImpact(saved: WelperSchedule, next: ApiTimeSlot[], visits: (Visit & { welperId: string })[]) {
  const first = saved.effectiveStartDate && iso(saved.effectiveStartDate);
  const last = saved.effectiveEndDate && iso(saved.effectiveEndDate);
  const affected = visits.filter(job => {
    const date = job.scheduledDate;
    if (job.welperId !== saved.id || !date || (first && date < first) || (last && date > last) ||
        !["accepted", "pending", "in_progress"].includes(job.status)) return false;
    const startTime = job.scheduledStartTime?.slice(0, 5);
    const endTime = job.scheduledEndTime?.slice(0, 5);
    const day = mondayFirstWeekday(date);
    if (day == null || !startTime || !endTime || startTime >= endTime) return false;
    const slot = { dayOfWeek: uiDayToApi(day), startTime, endTime };
    return (saved.flexibleWithoutHours && !saved.timeSlots.length || covers(saved.timeSlots, slot)) &&
      !(saved.flexibleWithoutHours && !next.length) && !covers(next, slot);
  });
  return affected.length;
}

// Keep real dates out of the recurring editor. The preview uses the same
// Monday-first grid, with visits retained even if an entire shift is removed.
export function previewWeek(
  dates: string[], intervals: ApiTimeSlot[], schedule: WelperSchedule,
  visits: (Visit & { welperId: string; id?: string; customerFirstName?: string | null })[],
  exceptions: (Block & { calendarId: string; id?: string })[], expanded = false,
) {
  const days = calendarDays(dates, visits.filter(v => v.welperId === schedule.id),
    exceptions.filter(e => e.calendarId === schedule.id));
  const first = schedule.effectiveStartDate && iso(schedule.effectiveStartDate);
  const last = schedule.effectiveEndDate && iso(schedule.effectiveEndDate);
  const blocks: PreviewBlock[] = [];
  for (const [column, { date, jobs, off }] of days.entries()) {
    const dayOfWeek = uiDayToApi(column);
    const shifts = (first && date < first) || (last && date > last) ? []
      : intervals.filter(s => s.dayOfWeek === dayOfWeek);
    const locked: PreviewBlock[] = [];
    function add(kind: PreviewBlock["kind"], start?: string | null, end?: string | null, name?: string | null, sourceId?: string) {
      const startTime = start?.slice(0, 5) ?? "";
      const endTime = end?.slice(0, 5) ?? "";
      const untimed = toMinutes(startTime) === null || toMinutes(endTime) === null || startTime >= endTime;
      const outside = kind !== "off" && !untimed && !(schedule.flexibleWithoutHours && !intervals.length)
        && !covers(shifts, { dayOfWeek, startTime, endTime });
      locked.push({ date, dayOfWeek, kind, name, outside, untimed,
        ...(kind === "off" ? { exceptionId: sourceId } : { bookingId: sourceId }),
        startTime: untimed ? "00:00" : startTime, endTime: untimed ? "24:00" : endTime });
    }
    for (const item of off) add("off", item.startTime, item.endTime, null, item.id);
    for (const job of jobs) add(job.status === "pending" ? "pending" : "booked",
      job.scheduledStartTime, job.scheduledEndTime, job.customerFirstName, job.id);
    locked.sort((a, b) => a.startTime.localeCompare(b.startTime));
    blocks.push(...locked);
    // Subtract the union of busy ranges, without splitting or changing saved slots.
    for (const shift of shifts) {
      let cursor = shift.startTime;
      for (const busy of locked) {
        if (busy.endTime <= cursor || busy.startTime >= shift.endTime) continue;
        if (cursor < busy.startTime) blocks.push({ date, dayOfWeek, kind: "working", startTime: cursor, endTime: busy.startTime });
        if (busy.endTime > cursor) cursor = busy.endTime;
      }
      if (cursor < shift.endTime) blocks.push({ ...shift, date, kind: "working", startTime: cursor });
    }
  }
  const bounds = gridBounds([...intervals, ...blocks.filter(b => !b.untimed)], expanded);
  // Paint all-day items across the visible grid without forcing a 24-hour view.
  for (const block of blocks) {
    if (!block.untimed) continue;
    block.startTime = fromMinutes(bounds.start);
    block.endTime = bounds.end === 1440 ? "24:00" : fromMinutes(bounds.end);
  }
  return {
    blocks, bounds,
    conflict: days.find(day => day.conflicts)?.date,
    outside: blocks.find(block => block.outside)?.date,
  };
}
