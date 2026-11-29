import { mondayFirstWeekday } from "./date-only";
import { toMinutes } from "./time";

/** Structural copy of `WeeklyAvailabilityTimeSlot` ("HH:mm" strings). */
export interface WeeklyHoursSlot {
  startTime: string;
  endTime: string;
}

/** Structural copy of `WeeklyAvailabilityDaySchedule`. */
export interface WeeklyHoursDay {
  slots: WeeklyHoursSlot[];
}

/**
 * `weeklyAvailability.schedule` from the BFF: seven entries, Monday → Sunday.
 */
export type WeeklyHoursSchedule = readonly WeeklyHoursDay[] | null | undefined;

/** The welper's slots on the weekday of `dateIso` ("YYYY-MM-DD"); empty when none or invalid. */
export function weeklyHoursForDate(schedule: WeeklyHoursSchedule, dateIso: string): WeeklyHoursSlot[] {
  const index = mondayFirstWeekday(dateIso);
  if (index === null || !schedule) return [];
  return schedule[index]?.slots ?? [];
}

/**
 * True when `start`–`end` ("HH:mm") fits entirely inside one of the welper's
 * slots for that weekday. False when there are no slots, or any input is invalid.
 */
export function isWithinWeeklyHours(
  schedule: WeeklyHoursSchedule,
  dateIso: string,
  start: string,
  end: string,
): boolean {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === null || e === null || e <= s) return false;
  return weeklyHoursForDate(schedule, dateIso).some((slot) => {
    const slotStart = toMinutes(slot.startTime);
    let slotEnd = toMinutes(slot.endTime);
    if (slotStart === null || slotEnd === null) return false;
    // "00:00" as an end time means midnight at the end of the day.
    if (slotEnd === 0 && slotStart > 0) slotEnd = 24 * 60;
    return slotStart <= s && e <= slotEnd;
  });
}
