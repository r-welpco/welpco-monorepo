import { toMinutes } from "./time";

/** Shortest weekly availability slot a welper can save. */
export const MIN_WEEKLY_SLOT_MINUTES = 60;

/** One weekly availability slot as edited in the app. */
export interface WeeklySlotInput {
  /** 0 = Sunday … 6 = Saturday. */
  dayOfWeek: number;
  /** "HH:mm". */
  startTime: string;
  /** "HH:mm". */
  endTime: string;
}

export type WeeklySlotErrorCode =
  | "invalid_day"
  | "invalid_time"
  | "end_not_after_start"
  | "too_short"
  | "overlap";

export interface WeeklySlotError {
  code: WeeklySlotErrorCode;
  /** For `overlap`: index of the first other slot on the same day this one overlaps. */
  overlapsWith?: number;
}

/**
 * Validates a weekly schedule before saving. Returns one entry per input slot
 * (same order): `null` when the slot is fine, else its first error, checked
 * in this order: day, time format, end after start, at least 60 minutes,
 * no overlap with another slot on the same day. Slots that only touch
 * (one ends when the next starts) don't overlap.
 */
export function validateWeeklySlots(
  slots: readonly WeeklySlotInput[],
): (WeeklySlotError | null)[] {
  const ranges = slots.map((slot) => ({
    day: slot.dayOfWeek,
    start: toMinutes(slot.startTime),
    end: toMinutes(slot.endTime),
  }));

  const errors: (WeeklySlotError | null)[] = ranges.map(({ day, start, end }) => {
    if (!Number.isInteger(day) || day < 0 || day > 6) return { code: "invalid_day" };
    if (start === null || end === null) return { code: "invalid_time" };
    if (end <= start) return { code: "end_not_after_start" };
    if (end - start < MIN_WEEKLY_SLOT_MINUTES) return { code: "too_short" };
    return null;
  });

  // Overlap only between slots that are otherwise valid.
  const valid = errors.map((e) => e === null);
  ranges.forEach((a, i) => {
    if (!valid[i]) return;
    const other = ranges.findIndex(
      (b, j) =>
        j !== i &&
        valid[j] &&
        b.day === a.day &&
        b.start! < a.end! &&
        a.start! < b.end!,
    );
    if (other !== -1) errors[i] = { code: "overlap", overlapsWith: other };
  });

  return errors;
}

/** True when `validateWeeklySlots` found no error. */
export function areWeeklySlotsValid(slots: readonly WeeklySlotInput[]): boolean {
  return validateWeeklySlots(slots).every((e) => e === null);
}
