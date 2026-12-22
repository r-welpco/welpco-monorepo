import { fromMinutes, toMinutes } from "./time";
import { apiDayToUi, type ApiTimeSlot, type SavedWeek } from "./week-draft";
import type { groupedHours, HoursDraft } from "./grouped-hours";
import type { TimeOffAction } from "./welper-calendar";

export interface WeeklyGridProps {
  welperId: string;
  preview?: SavedWeek & { id: string; flexibleWithoutHours?: boolean };
  editor: ReturnType<typeof groupedHours>;
  disabled: boolean;
  onChange: (draft: HoursDraft) => void;
  onTimeOff: (action: TimeOffAction) => void;
}

export interface IntervalSelection {
  original: ApiTimeSlot | null;
  value: ApiTimeSlot;
}

// Calendar libraries require dates. Use a fixed Monday-based week in local
// wall time, never the week of a DST transition or a customer's appointment.
// Only weekdays and clock strings cross the API boundary.
export function gridDate(column: number, clock = "00:00") {
  return new Date(2024, 0, 1 + column, 0, toMinutes(clock) ?? 0);
}

/** "09:00" as the grid shows it: "9 AM", "9:30 AM"; French keeps the 24-hour clock. */
export function gridClock(value: string, locale: string): string {
  const minutes = toMinutes(value);
  if (minutes === null || locale.startsWith("fr")) return value;
  const hour = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""}\u00a0${hour < 12 ? "AM" : "PM"}`;
}

export function gridRange(slot: ApiTimeSlot) {
  const column = apiDayToUi(slot.dayOfWeek);
  return { start: gridDate(column, slot.startTime), end: gridDate(column, slot.endTime) };
}

export function gridInterval(start: Date, end?: Date): ApiTimeSlot | null {
  const minutes = start.getHours() * 60 + start.getMinutes();
  const duration = end ? (end.getTime() - start.getTime()) / 60000 : 60;
  if (!Number.isFinite(duration) || duration <= 0 || minutes + duration > 1440) return null;
  return {
    dayOfWeek: start.getDay(),
    startTime: fromMinutes(minutes),
    endTime: minutes + duration === 1440 ? "24:00" : fromMinutes(minutes + duration),
  };
}

// Keep the normal week compact. Never hide early or late working hours.
export function gridBounds(intervals: ApiTimeSlot[], expanded: boolean) {
  if (expanded) return { start: 0, end: 1440 };
  const first = Math.min(480, ...intervals.map((s) => toMinutes(s.startTime)!));
  const last = Math.max(1140, ...intervals.map((s) => toMinutes(s.endTime)!));
  return {
    start: Math.max(0, Math.floor(first / 60) * 60 - 60),
    end: Math.min(1440, Math.ceil(last / 60) * 60 + 60),
  };
}

export function gridError(error: string | null) {
  switch (error) {
    case null: return null;
    case "stale": return "stale";
    case "overlap": return "errors.overlap";
    case "too_short": return "errors.tooShort";
    case "end_not_after_start": return "errors.endAfterStart";
    default: return "errors.missing";
  }
}
