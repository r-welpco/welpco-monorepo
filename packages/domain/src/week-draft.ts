/**
 * Shared weekly hours editor. Edits stay in a draft until Save.
 *
 * The UI lists days Monday first (index 0 = Monday … 6 = Sunday); the API
 * uses `dayOfWeek` 0 = Sunday … 6 = Saturday.
 */
import { fromMinutes, MINUTES_PER_DAY, toMinutes } from "./time";
import { MIN_WEEKLY_SLOT_MINUTES, validateWeeklySlots, type WeeklySlotErrorCode, type WeeklySlotInput } from "./weekly-slots";

export type ApiTimeSlot = WeeklySlotInput;

export interface SlotDraft {
  /** Stable key for list rendering and edits. */
  key: string;
  start: string;
  end: string;
}

export interface DayDraft {
  slots: SlotDraft[];
  /** Hours set aside when the day is switched off, restored when switched back on. */
  stash: SlotDraft[];
}

export interface WeekDraft {
  days: DayDraft[];
  /** Counter for new slot keys. */
  seq: number;
}

/** Shortest slot the BFF can book (1 hour). */
export const MIN_SLOT_MINUTES = MIN_WEEKLY_SLOT_MINUTES;
export const DEFAULT_SLOT = { start: "09:00", end: "17:00" } as const;
const LATEST_END = "23:45";

/** Monday-first UI index → API dayOfWeek (0 = Sunday). */
export function uiDayToApi(uiDay: number): number {
  return (uiDay + 1) % 7;
}

/** API dayOfWeek (0 = Sunday) → Monday-first UI index. */
export function apiDayToUi(dayOfWeek: number): number {
  return (((dayOfWeek + 6) % 7) + 7) % 7;
}

/** "9:00", "09:00:00" → "09:00"; keeps "24:00" (end of day). Unparseable values pass through. */
export function normalizeTime(time: string): string {
  const minutes = toMinutes(time);
  if (minutes === null) return time;
  return minutes === MINUTES_PER_DAY ? "24:00" : fromMinutes(minutes);
}

function compareSlots(a: { start: string; end: string }, b: { start: string; end: string }): number {
  return (toMinutes(a.start) ?? 0) - (toMinutes(b.start) ?? 0) || (toMinutes(a.end) ?? 0) - (toMinutes(b.end) ?? 0);
}

export function emptyWeek(): WeekDraft {
  return { days: Array.from({ length: 7 }, () => ({ slots: [], stash: [] })), seq: 0 };
}

/** Draft from the saved schedule, each day's slots sorted by start. */
export function draftFromApi(timeSlots: readonly ApiTimeSlot[] | null | undefined): WeekDraft {
  const week = emptyWeek();
  for (const slot of timeSlots ?? []) {
    if (!Number.isInteger(slot.dayOfWeek) || slot.dayOfWeek < 0 || slot.dayOfWeek > 6) continue;
    const day = week.days[apiDayToUi(slot.dayOfWeek)]!;
    day.slots.push({ key: `s${week.seq++}`, start: normalizeTime(slot.startTime), end: normalizeTime(slot.endTime) });
  }
  for (const day of week.days) day.slots.sort(compareSlots);
  return week;
}

/** API payload, ordered Sunday → Saturday then by start time. */
export function draftToApi(week: WeekDraft): ApiTimeSlot[] {
  return week.days
    .flatMap((day, uiDay) =>
      [...day.slots].sort(compareSlots).map((slot) => ({
        dayOfWeek: uiDayToApi(uiDay),
        startTime: slot.start,
        endTime: slot.end,
      })),
    )
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || compareSlots(
      { start: a.startTime, end: a.endTime },
      { start: b.startTime, end: b.endTime },
    ));
}

/** True when the draft would save something different from `saved`. */
export function isDirty(week: WeekDraft, saved: readonly ApiTimeSlot[] | null | undefined): boolean {
  return JSON.stringify(draftToApi(week)) !== JSON.stringify(draftToApi(draftFromApi(saved)));
}

export type WeekAction =
  | { type: "reset"; timeSlots: readonly ApiTimeSlot[] | null | undefined }
  | { type: "toggleDay"; day: number; open: boolean }
  | { type: "addSlot"; day: number }
  | { type: "removeSlot"; day: number; key: string }
  | { type: "setTime"; day: number; key: string; field: "start" | "end"; value: string }
  | { type: "copyDay"; from: number; to: readonly number[] };

/** A sensible next slot after the day's last one; the default 9–5 for an empty day. */
export function nextSlotTimes(slots: readonly SlotDraft[]): { start: string; end: string } {
  const lastEnd = Math.max(-1, ...slots.map((slot) => toMinutes(slot.end) ?? -1));
  if (lastEnd < 0) return { ...DEFAULT_SLOT };
  const start = lastEnd + MIN_SLOT_MINUTES;
  const latest = toMinutes(LATEST_END)!;
  if (start + MIN_SLOT_MINUTES > latest) return { ...DEFAULT_SLOT };
  return { start: fromMinutes(start), end: fromMinutes(Math.min(start + 2 * MIN_SLOT_MINUTES, latest)) };
}

function withDay(week: WeekDraft, index: number, update: (day: DayDraft) => DayDraft, seq = week.seq): WeekDraft {
  if (index < 0 || index > 6) return week;
  return { seq, days: week.days.map((day, i) => (i === index ? update(day) : day)) };
}

export function weekReducer(week: WeekDraft, action: WeekAction): WeekDraft {
  switch (action.type) {
    case "reset":
      return draftFromApi(action.timeSlots);
    case "toggleDay": {
      const day = week.days[action.day];
      if (!day) return week;
      if (!action.open) {
        if (day.slots.length === 0) return week;
        return withDay(week, action.day, () => ({ slots: [], stash: day.slots }));
      }
      if (day.slots.length > 0) return week;
      if (day.stash.length > 0) return withDay(week, action.day, () => ({ slots: day.stash, stash: [] }));
      return withDay(week, action.day, () => ({ slots: [{ key: `s${week.seq}`, ...DEFAULT_SLOT }], stash: [] }), week.seq + 1);
    }
    case "addSlot": {
      const day = week.days[action.day];
      if (!day) return week;
      const slot = { key: `s${week.seq}`, ...nextSlotTimes(day.slots) };
      return withDay(week, action.day, (d) => ({ slots: [...d.slots, slot], stash: [] }), week.seq + 1);
    }
    case "removeSlot":
      return withDay(week, action.day, (d) => ({ ...d, slots: d.slots.filter((slot) => slot.key !== action.key) }));
    case "setTime":
      return withDay(week, action.day, (d) => ({
        ...d,
        slots: d.slots.map((slot) => (slot.key === action.key ? { ...slot, [action.field]: action.value } : slot)),
      }));
    case "copyDay": {
      const source = week.days[action.from];
      if (!source) return week;
      let seq = week.seq;
      const targets = new Set(action.to.filter((d) => d !== action.from && d >= 0 && d <= 6));
      const days = week.days.map((day, i) =>
        targets.has(i)
          ? { slots: source.slots.map((slot) => ({ key: `s${seq++}`, start: slot.start, end: slot.end })), stash: [] }
          : day,
      );
      return { days, seq };
    }
    default:
      return week;
  }
}

export type SlotError = "missing" | "endAfterStart" | "tooShort" | "overlap";

const SLOT_ERRORS: Record<WeeklySlotErrorCode, SlotError> = {
  invalid_day: "missing",
  invalid_time: "missing",
  end_not_after_start: "endAfterStart",
  too_short: "tooShort",
  overlap: "overlap",
};

/**
 * Per-slot problems keyed by slot key, using the shared rules
 * (`validateWeeklySlots`): times set, end after start, at least an hour, no
 * overlap with another slot on the same day (touching is fine; both
 * overlapping slots are flagged).
 */
export function validateWeek(week: WeekDraft): Record<string, SlotError> {
  const slots = week.days.flatMap((day, uiDay) => day.slots.map((slot) => ({ key: slot.key, uiDay, slot })));
  const results = validateWeeklySlots(
    slots.map(({ uiDay, slot }) => ({ dayOfWeek: uiDayToApi(uiDay), startTime: slot.start, endTime: slot.end })),
  );
  const errors: Record<string, SlotError> = {};
  results.forEach((error, i) => {
    if (error) errors[slots[i]!.key] = SLOT_ERRORS[error.code];
  });
  return errors;
}

/** Days with at least one slot, Monday first. */
export function openDays(week: WeekDraft): boolean[] {
  return week.days.map((day) => day.slots.length > 0);
}

/** Group only identical intervals. API weekdays stay Sunday = 0, even in a Monday-first UI. */
export type WeeklyGroup = Omit<ApiTimeSlot, "dayOfWeek"> & { days: number[] };

export function groupWeeklySlots(slots: readonly ApiTimeSlot[]): WeeklyGroup[] {
  const groups = new Map<string, WeeklyGroup>();
  for (const { dayOfWeek, startTime, endTime } of slots) {
    const key = startTime + "-" + endTime;
    const group: WeeklyGroup = groups.get(key) ?? { startTime, endTime, days: [] };
    group.days.push(dayOfWeek);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function ungroupWeeklySlots(groups: readonly WeeklyGroup[]): ApiTimeSlot[] {
  return groups.flatMap(({ days, startTime, endTime }) =>
    days.map((dayOfWeek) => ({ dayOfWeek, startTime, endTime })),
  ).sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
}

/** A refetch can replace the saved week, but must never silently rebase unsaved hours. */
export type SavedWeek = {
  readOnly?: boolean;
  timeSlots: ApiTimeSlot[];
  revision?: string;
  recurringPattern: string;
  effectiveStartDate?: Date;
  effectiveEndDate?: Date;
};

export function weekVersion(schedule: SavedWeek): string {
  return schedule.revision ?? JSON.stringify([
    draftToApi(draftFromApi(schedule.timeSlots)), schedule.recurringPattern,
    schedule.effectiveStartDate, schedule.effectiveEndDate,
  ]);
}

export type WeekEdit = { week: WeekDraft; version: string };

export function editWeek(saved: SavedWeek, edit: WeekEdit | null, actions: WeekAction[]): WeekEdit | null {
  const week = actions.reduce(weekReducer, edit?.week ?? draftFromApi(saved.timeSlots));
  if (!isDirty(week, saved.timeSlots) && !week.days.some((day) => day.stash.length)) return null;
  return { week, version: edit?.version ?? weekVersion(saved) };
}

export function weeklyUpdate(saved: SavedWeek, week: WeekDraft) {
  return {
    revision: saved.revision,
    recurringPattern: "weekly" as const,
    effectiveStartDate: saved.effectiveStartDate,
    effectiveEndDate: saved.effectiveEndDate,
    timeSlots: draftToApi(week),
  };
}
