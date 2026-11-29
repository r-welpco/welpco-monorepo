import { checkInState, countdown, dayPeriod, pickTodayCards, type TodayJob } from "../today";

const NOW = new Date(2026, 10, 6, 10, 0); // Fri Nov 6 2026, 10:00 local

function job(id: string, status: string, date: string | null, start: string | null, extra: Partial<TodayJob> = {}): TodayJob {
  return { id, status, scheduledDate: date, scheduledStartTime: start, scheduledEndTime: null, ...extra };
}

describe("pickTodayCards", () => {
  it("picks the job in progress, the next accepted one and a couple after it", () => {
    const cards = pickTodayCards(
      {
        inProgress: [job("ip2", "in_progress", "2026-11-06", "11:00"), job("ip1", "in_progress", "2026-11-06", "08:00")],
        accepted: [
          job("later2", "accepted", "2026-11-09", "09:00"),
          job("stale", "accepted", "2026-11-05", "09:00"),
          job("next", "accepted", "2026-11-06", "14:00"),
          job("later1", "accepted", "2026-11-07", "09:00"),
          job("later3", "accepted", "2026-11-10", "09:00"),
        ],
      },
      NOW,
    );
    expect(cards.current?.id).toBe("ip1");
    expect(cards.next?.id).toBe("next");
    expect(cards.later.map((j) => j.id)).toEqual(["later1", "later2"]);
  });

  it("is empty without jobs", () => {
    expect(pickTodayCards({ inProgress: [], accepted: [] }, NOW)).toEqual({ current: null, next: null, later: [] });
  });
});

describe("countdown", () => {
  const now = NOW.getTime();
  const min = 60_000;
  it("uses minutes, hours (+ minutes under 3 h), then days", () => {
    expect(countdown(now - min, now)).toEqual({ kind: "overdue" });
    expect(countdown(now + 45 * min, now)).toEqual({ kind: "minutes", minutes: 45 });
    expect(countdown(now + 135 * min, now)).toEqual({ kind: "hours", hours: 2, minutes: 15 });
    expect(countdown(now + 5 * 60 * min + 20 * min, now)).toEqual({ kind: "hours", hours: 5, minutes: 0 });
    expect(countdown(now + 50 * 60 * min, now)).toEqual({ kind: "days", days: 2 });
  });
});

describe("checkInState", () => {
  const now = NOW.getTime();
  it("uses checkInAvailableAt when present", () => {
    const opensAt = new Date(2026, 10, 6, 13, 0).toISOString();
    expect(checkInState(job("a", "accepted", "2026-11-06", "14:00", { checkInAvailableAt: opensAt }), now)).toEqual({
      kind: "opensAt",
      at: Date.parse(opensAt),
    });
  });

  it("falls back to an hour before the start, open once reached", () => {
    expect(checkInState(job("a", "accepted", "2026-11-06", "10:30"), now)).toEqual({ kind: "open" });
    expect(checkInState(job("b", "accepted", "2026-11-06", "12:00"), now)).toEqual({
      kind: "opensAt",
      at: new Date(2026, 10, 6, 11, 0).getTime(),
    });
  });

  it("says nothing for far-off, unscheduled or non-accepted jobs", () => {
    expect(checkInState(job("a", "accepted", "2026-11-12", "10:00"), now)).toBeNull();
    expect(checkInState(job("b", "accepted", null, null), now)).toBeNull();
    expect(checkInState(job("c", "in_progress", "2026-11-06", "10:30"), now)).toBeNull();
  });
});

describe("dayPeriod", () => {
  it("splits the day", () => {
    expect(dayPeriod(6)).toBe("morning");
    expect(dayPeriod(13)).toBe("afternoon");
    expect(dayPeriod(20)).toBe("evening");
    expect(dayPeriod(2)).toBe("evening");
  });
});
