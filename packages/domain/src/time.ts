/** Minutes in a day. */
export const MINUTES_PER_DAY = 24 * 60;

const TIME = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * "HH:mm" → minutes since midnight. Accepts "H:mm" and a trailing ":ss"
 * (ignored) and "24:00" (end of day, 1440). Null when invalid.
 */
export function toMinutes(time: string | null | undefined): number | null {
  const match = time ? TIME.exec(time.trim()) : null;
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (m > 59) return null;
  if (h === 24 && m === 0) return MINUTES_PER_DAY;
  if (h > 23) return null;
  return h * 60 + m;
}

/** Minutes since midnight → "HH:mm". Wraps around the day (1500 → "01:00", -30 → "23:30"). */
export function fromMinutes(minutes: number): string {
  const whole = Math.round(minutes);
  const wrapped = ((whole % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${pad2(Math.floor(wrapped / 60))}:${pad2(wrapped % 60)}`;
}

/** Adds minutes to "HH:mm" (wrapping past midnight). Null when `time` is invalid. */
export function addMinutes(time: string, delta: number): string | null {
  const start = toMinutes(time);
  return start === null ? null : fromMinutes(start + delta);
}

/** `end - start` in minutes (negative when end is earlier). Null when either is invalid. */
export function minutesBetween(start: string, end: string): number | null {
  const a = toMinutes(start);
  const b = toMinutes(end);
  return a === null || b === null ? null : b - a;
}

/** Rounds minutes to the nearest multiple of `step` (default 15). */
export function snapToStep(minutes: number, step = 15): number {
  if (step <= 0) return minutes;
  return Math.round(minutes / step) * step;
}
