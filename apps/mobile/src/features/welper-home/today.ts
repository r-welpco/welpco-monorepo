/**
 * What the Today tab shows (docs/mobile-phase-3-plan.md, W-D1): the job under
 * way, the next one with a countdown and its check-in window. Pure, so it is
 * unit tested.
 */
import { canCheckInNow, todayLocalIso, welperUpcomingJobs } from "@welpco/domain";
import { bookingStartMs } from "@/features/bookings/schedule";

/** Structural subset of a booking the Today tab needs. */
export interface TodayJob {
  id: string;
  status: string;
  scheduledDate: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  timezoneName?: string | null;
  checkInAvailableAt?: string | null;
  availableActions?: readonly string[] | null;
}

/** Check-in opens this long before the start (BFF rule). */
export const CHECK_IN_LEAD_MS = 60 * 60_000;
const DAY_MS = 86_400_000;

export interface TodayCards<T extends TodayJob> {
  /** A job in progress (the earliest, if there are several). */
  current: T | null;
  /** The next accepted job from today on. */
  next: T | null;
  /** A couple more after `next`. */
  later: T[];
}

/**
 * Picks the cards for Today. Accepted jobs dated before today are stale (the
 * BFF closes them out) and are skipped.
 */
export function pickTodayCards<T extends TodayJob>(
  jobs: { inProgress: readonly T[]; accepted: readonly T[] },
  now: Date = new Date(),
  laterCount = 2,
): TodayCards<T> {
  const today = todayLocalIso(now);
  const current = welperUpcomingJobs(jobs.inProgress).find((job) => job.status === "in_progress") ?? null;
  const upcoming = welperUpcomingJobs(jobs.accepted).filter(
    (job) => job.status === "accepted" && (!job.scheduledDate || job.scheduledDate.slice(0, 10) >= today),
  );
  return { current, next: upcoming[0] ?? null, later: upcoming.slice(1, 1 + laterCount) };
}

export type Countdown =
  | { kind: "overdue" }
  | { kind: "minutes"; minutes: number }
  | { kind: "hours"; hours: number; minutes: number }
  | { kind: "days"; days: number };

/** Time until a start: minutes under an hour, hours (+ minutes under 3 h) under a day, then days. */
export function countdown(startMs: number, nowMs: number): Countdown {
  const diff = startMs - nowMs;
  if (diff <= 0) return { kind: "overdue" };
  const totalMinutes = Math.ceil(diff / 60_000);
  if (totalMinutes < 60) return { kind: "minutes", minutes: totalMinutes };
  if (diff < DAY_MS) {
    const hours = Math.floor(totalMinutes / 60);
    return { kind: "hours", hours, minutes: hours < 3 ? totalMinutes % 60 : 0 };
  }
  return { kind: "days", days: Math.max(1, Math.round(diff / DAY_MS)) };
}

export type CheckInState = { kind: "open" } | { kind: "opensAt"; at: number } | null;

/**
 * Check-in window for an accepted job: open when the BFF allows it (or from
 * `checkInAvailableAt`, else an hour before the start). An upcoming opening
 * is only worth mentioning within the next day.
 */
export function checkInState(job: TodayJob, nowMs: number): CheckInState {
  if (job.status !== "accepted") return null;
  if (canCheckInNow(job, new Date(nowMs))) return { kind: "open" };
  const parsed = job.checkInAvailableAt ? Date.parse(job.checkInAvailableAt) : Number.NaN;
  const start = bookingStartMs(job);
  const opensAt = Number.isFinite(parsed) ? parsed : start === null ? null : start - CHECK_IN_LEAD_MS;
  if (opensAt === null) return null;
  if (nowMs >= opensAt) return { kind: "open" };
  if (opensAt - nowMs < DAY_MS) return { kind: "opensAt", at: opensAt };
  return null;
}

export type DayPeriod = "morning" | "afternoon" | "evening";

export function dayPeriod(hour: number): DayPeriod {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}
