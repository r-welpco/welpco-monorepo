import { parseDateOnly } from "./date-only";
import { serviceTodayIso, timeZoneOffsetMs, zonedStartMs } from "./booking-window";
import { fromMinutes, toMinutes } from "./time";
import type { WeeklyHoursSlot } from "./weekly-hours";

type Openings = { zone: string; flexible: boolean; days: { date: string; windows: WeeklyHoursSlot[] }[] };

export function openingRangeStart(today: string, selected: string | null) {
  if (!selected || !parseDateOnly(selected)) return today;
  return Date.parse(selected) - Date.parse(today) >= 14 * 86400000 ? selected : today;
}

/** Keep exact inputs valid between the suggested starts. Endpoints may touch. */
export function visitOptions(
  openings: Openings | undefined, selected: string | null, start: string | null, duration: number, now: number,
  latestStart?: number,
) {
  const zone = openings?.zone;
  const today = serviceTodayIso(zone, now);
  const local = new Date(now + (zone ? timeZoneOffsetMs(zone, now) : -new Date(now).getTimezoneOffset() * 60000));
  const nextMinute = local.getUTCHours() * 60 + local.getUTCMinutes() + 1;
  const requested = toMinutes(start);
  const lastDate = latestStart == null ? null : serviceTodayIso(zone, latestStart);
  const lastMinute = latestStart == null ? null :
    Math.floor((latestStart + (zone ? timeZoneOffsetMs(zone, latestStart) : -new Date(latestStart).getTimezoneOffset() * 60000) - Date.parse(lastDate!)) / 60000);
  const days = (openings?.days ?? []).map(({ date, windows }) => {
    const starts = new Set<number>();
    let fits = false;
    const midnight = Date.parse(date);
    // Only check individual clock conversions on a day with a change of offset.
    const transition = zone && timeZoneOffsetMs(zone, midnight) !== timeZoneOffsetMs(zone, midnight + 86400000);
    const validClock = (minute: number) => {
      if (!transition || !zone) return true;
      const a = zonedStartMs(date, fromMinutes(minute), zone);
      const b = zonedStartMs(date, fromMinutes(minute + duration), zone);
      return a !== null && b !== null && (latestStart == null || a <= latestStart) && b - a === duration * 60000 &&
        a + timeZoneOffsetMs(zone, a) === midnight + minute * 60000 &&
        b + timeZoneOffsetMs(zone, b) === midnight + (minute + duration) * 60000;
    };
    for (const window of windows) {
      const first = Math.max(toMinutes(window.startTime) ?? 0, date === today ? nextMinute : 0);
      if (lastDate && date > lastDate) continue;
      const last = Math.min(Math.min(1439, toMinutes(window.endTime) ?? 0) - duration,
        date === lastDate ? lastMinute! : 1439);
      if (date < today || first > last) continue;
      if (requested !== null && requested >= first && requested <= last && validClock(requested)) {
        fits = true;
        starts.add(requested);
      }
      const rounded = Math.ceil(first / 15) * 15;
      if (rounded > last && validClock(first)) starts.add(first);
      for (let at = rounded; at <= last; at += 15) {
        if (at !== rounded && at % 60 !== 0 && at + 15 <= last) continue;
        if (validClock(at)) starts.add(at);
      }
    }
    const all = [...starts].sort((a, b) => a - b);
    // For flexible requests lead with daytime options. Other times remain editable.
    const daytime = all.filter((at) => (at >= 480 && at <= 1140) ||
      (requested !== null && Math.abs(at - requested) <= 60));
    const shown = openings?.flexible && daytime.length ? daytime : all;
    const nearest = !fits && requested !== null && shown.length
      ? shown.reduce((a, b) => Math.abs(b - requested) <= Math.abs(a - requested) ? b : a)
      : null;
    return { date, fits, nearest: nearest === null ? null : fromMinutes(nearest), starts: shown.map(fromMinutes) };
  });
  const day = days.find((item) => item.date === selected);
  const available = days.filter((item) => item.starts.length > 0);
  const next = available.find((item) => item.date > (selected ?? "")) ?? available[0];
  return { days, day, next };
}
