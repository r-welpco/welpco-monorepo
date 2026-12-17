import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { groupJobs, segmentCount, sortRequests } from "../grouping";

function job(id: string, status: string, date: string | null, time: string | null = "10:00", createdAt = "2026-11-01T12:00:00Z") {
  return {
    id,
    status,
    scheduledDate: date,
    scheduledStartTime: date ? time : null,
    timezoneName: "America/Toronto",
    createdAt,
  } as Pick<BookingItem, "id" | "status" | "scheduledDate" | "scheduledStartTime" | "timezoneName" | "createdAt">;
}

describe("requests", () => {
  it("keeps only pending, soonest first, unscheduled last", () => {
    const sorted = sortRequests([
      job("late", "pending", "2026-11-20"),
      job("accepted", "accepted", "2026-11-08"),
      job("tbd-old", "pending", null, null, "2026-11-01T00:00:00Z"),
      job("soon", "pending", "2026-11-08", "09:00"),
      job("tbd-new", "pending", null, null, "2026-11-03T00:00:00Z"),
      job("soon-later", "pending", "2026-11-08", "15:00"),
    ], Date.parse("2026-11-01T12:00:00Z"));
    expect(sorted.map((b) => b.id)).toEqual(["soon", "soon-later", "late", "tbd-new", "tbd-old"]);
  });

  it("puts elapsed requests after current ones without losing them", () => {
    const sorted = sortRequests([
      job("old", "pending", "2026-11-02"),
      job("next", "pending", "2026-11-10"),
      job("recent", "pending", "2026-11-04"),
    ], Date.parse("2026-11-06T12:00:00Z"));
    expect(sorted.map((b) => b.id)).toEqual(["next", "recent", "old"]);
  });

  it("drops duplicate ids from overlapping pages", () => {
    expect(sortRequests([job("a", "pending", "2026-11-08"), job("a", "pending", "2026-11-08")])).toHaveLength(1);
  });
});

describe("jobs segments", () => {
  const groups = groupJobs([
    job("next-week", "accepted", "2026-11-14"),
    job("now", "in_progress", "2026-11-06"),
    job("tomorrow", "accepted", "2026-11-07"),
    job("pending", "pending", "2026-11-07"),
    job("done-old", "completed", "2026-10-01"),
    job("paid", "payment_released", "2026-10-20"),
    job("cancelled", "cancelled", "2026-11-02"),
    job("declined", "declined", null, null, "2026-10-25T00:00:00Z"),
    job("disputed", "disputed", "2026-10-10"),
    job("no-show", "no_show", "2026-09-01"),
  ]);

  it("pins in-progress and sorts upcoming soonest first; pending isn't a job yet", () => {
    expect(groups.inProgress.map((b) => b.id)).toEqual(["now"]);
    expect(groups.upcoming.map((b) => b.id)).toEqual(["tomorrow", "next-week"]);
  });

  it("puts everything that ended in Past, most recent first", () => {
    expect(groups.past.map((b) => b.id)).toEqual(["cancelled", "declined", "paid", "disputed", "done-old", "no-show"]);
  });

  it("counts in-progress toward Upcoming", () => {
    expect(segmentCount(groups, "upcoming")).toBe(3);
    expect(segmentCount(groups, "past")).toBe(6);
  });
});
