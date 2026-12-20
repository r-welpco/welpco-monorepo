import { fromMinutes, toMinutes } from "./time";
import { validateWeeklySlots } from "./weekly-slots";
import {
  DEFAULT_SLOT, draftFromApi, draftToApi, groupWeeklySlots, isDirty, ungroupWeeklySlots,
  weeklyUpdate, weekVersion, type ApiTimeSlot, type SavedWeek, type WeeklyGroup,
} from "./week-draft";

export const WEEK_PRESETS = {
  weekdays: [1, 2, 3, 4, 5],
  weekends: [6, 0],
  everyDay: [1, 2, 3, 4, 5, 6, 0],
} as const;

export function toggleWeekday(days: number[], day: number) {
  return WEEK_PRESETS.everyDay.filter((d) => d === day ? !days.includes(d) : days.includes(d));
}

export function selectedPreset(days: number[]) {
  return (Object.keys(WEEK_PRESETS) as (keyof typeof WEEK_PRESETS)[]).find((key) =>
    days.length === WEEK_PRESETS[key].length && WEEK_PRESETS[key].every((d) => days.includes(d)),
  );
}

export type HoursDraft = {
  version: string;
  groups: WeeklyGroup[];
  previous: HoursDraft | null;
};

function suggestGroup(groups: WeeklyGroup[]): WeeklyGroup {
  const times = { startTime: DEFAULT_SLOT.start, endTime: DEFAULT_SLOT.end };
  if (!groups.length) return { ...times, days: [...WEEK_PRESETS.weekdays] };
  // Offer the afternoon on the same days after a morning shift.
  const first = groups[0]!;
  const end = toMinutes(first.endTime);
  if (groups.length === 1 && end !== null && end <= 15 * 60) {
    return { ...times, days: first.days, startTime: fromMinutes(end + 60) };
  }
  const open = new Set(groups.flatMap((group) => group.days));
  const days = WEEK_PRESETS.everyDay.filter((day) => !open.has(day));
  // Don't preselect an arbitrary set of days for a custom schedule.
  return { ...times, days: days.length === 1 || selectedPreset(days) ? days : [] };
}

// Keep groups independent during editing, even when two times temporarily match.
// Only expand back to API weekdays for validation and the existing weekly save.
export function groupedHours(saved: SavedWeek | undefined, draft: HoursDraft | null) {
  const groups = draft?.groups ?? groupWeeklySlots(draftToApi(draftFromApi(saved?.timeSlots)));
  const slots = groups.flatMap(({ days, startTime, endTime }, index) =>
    days.map((dayOfWeek) => ({ index, dayOfWeek, startTime, endTime })),
  );
  const issues = validateWeeklySlots(slots);
  const errors = groups.map((group, index) => {
    if (!group.days.length) return { code: "days" as const };
    const i = slots.findIndex((slot, i) => slot.index === index && issues[i]);
    if (i < 0) return null;
    const code = issues[i]!.code;
    if (code === "overlap") return { code, day: slots[i]!.dayOfWeek };
    if (code === "too_short") return { code: "tooShort" as const };
    if (code === "end_not_after_start") return { code: "endAfterStart" as const };
    return { code: "missing" as const };
  });
  const valid = !errors.some(Boolean);
  const week = draftFromApi(ungroupWeeklySlots(groups));
  const dirty = !!draft && (!valid || isDirty(week, saved?.timeSlots));
  const stale = !!draft && !!saved && draft.version !== weekVersion(saved);
  const minutes = valid ? slots.reduce((total, s) => total + toMinutes(s.endTime)! - toMinutes(s.startTime)!, 0) : 0;

  function change(next: WeeklyGroup[]): HoursDraft | null {
    if (!saved || saved.readOnly || stale) return draft;
    return { groups: next, version: draft?.version ?? weekVersion(saved), previous: draft };
  }

  return {
    groups, errors, dirty, valid, stale, minutes,
    intervals: ungroupWeeklySlots(groups),
    // A calendar gesture changes exactly one weekday, even in a shared group.
    // Validate before replacing anything so a rejected edit never loses hours.
    changeInterval(original: ApiTimeSlot | null, next: ApiTimeSlot | null) {
      const remaining = ungroupWeeklySlots(groups);
      if (original) {
        const index = remaining.findIndex((s) => s.dayOfWeek === original.dayOfWeek &&
          s.startTime === original.startTime && s.endTime === original.endTime);
        if (index < 0) return { error: "stale" as const, draft: null };
        remaining.splice(index, 1);
      }
      if (next) {
        const issue = validateWeeklySlots([next, ...remaining])[0];
        if (issue) return { error: issue.code, draft: null };
        remaining.push(next);
      }
      if (!valid || stale || !saved || saved.readOnly) return { error: "stale" as const, draft: null };
      return { error: null, draft: change(groupWeeklySlots(remaining)) };
    },
    days: new Set(slots.map((slot) => slot.dayOfWeek)).size,
    update: saved && !saved.readOnly && dirty && valid && !stale ? weeklyUpdate(saved, week) : null,
    add: () => change([...groups, suggestGroup(groups)]),
    edit(index: number, patch: Partial<WeeklyGroup>) {
      const current = groups[index];
      if (!current) return draft;
      const next = { ...current, ...patch };
      if (next.startTime === current.startTime && next.endTime === current.endTime &&
          next.days.length === current.days.length && next.days.every((d) => current.days.includes(d))) {
        return draft;
      }
      return change(groups.map((group, i) => i === index ? next : group));
    },
    remove: (index: number) => change(groups.filter((_, i) => i !== index)),
  };
}

/** Exact duration, including schedules saved outside the picker interval. */
export function hoursLabel(minutes: number) {
  return [minutes >= 60 ? Math.floor(minutes / 60) + " h" : "", minutes % 60 ? minutes % 60 + " min" : ""]
    .filter(Boolean).join(" ");
}
