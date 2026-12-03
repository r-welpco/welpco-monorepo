import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { bookingCountdown, daysUntil, groupBookings, shouldLoadMoreForSegment, upcomingRows } from "../grouping";

type G = Parameters<typeof groupBookings>[0][number];

let seq = 0;
function b(overrides: Partial<BookingItem>): G {
  seq += 1;
  return {
    id: `b${seq}`,
    status: "accepted",
    scheduledDate: "2026-12-01",
    scheduledStartTime: "10:00",
    timezoneName: "America/Toronto",
    createdAt: `2026-11-0${(seq % 9) + 1}T12:00:00Z`,
    paymentPhase: "authorized",
    paymentAuthorizationStatus: null,
    ...overrides,
  } as G;
}

describe("groupBookings", () => {
  it("splits upcoming and past by status", () => {
    const items = [
      b({ id: "p", status: "pending" }),
      b({ id: "a", status: "accepted" }),
      b({ id: "i", status: "in_progress" }),
      b({ id: "c", status: "completed" }),
      b({ id: "r", status: "payment_released" }),
      b({ id: "x", status: "cancelled" }),
      b({ id: "d", status: "declined" }),
      b({ id: "u", status: "disputed" }),
      b({ id: "n", status: "no_show" }),
    ];
    const { upcoming, past } = groupBookings(items);
    expect(upcoming.map((x) => x.id).sort()).toEqual(["a", "i", "p"]);
    expect(past.map((x) => x.id).sort()).toEqual(["c", "d", "n", "r", "u", "x"]);
  });

  it("orders upcoming soonest first (unscheduled last) and past most recent first", () => {
    const items = [
      b({ id: "later", scheduledDate: "2026-12-20" }),
      b({ id: "none", scheduledDate: null }),
      b({ id: "soon", scheduledDate: "2026-12-02" }),
      b({ id: "soonEarly", scheduledDate: "2026-12-02", scheduledStartTime: "08:00" }),
      b({ id: "old", status: "completed", scheduledDate: "2026-10-01" }),
      b({ id: "recent", status: "completed", scheduledDate: "2026-11-01" }),
    ];
    const { upcoming, past } = groupBookings(items);
    expect(upcoming.map((x) => x.id)).toEqual(["soonEarly", "soon", "later", "none"]);
    expect(past.map((x) => x.id)).toEqual(["recent", "old"]);
  });

  it("pins bookings that need the customer", () => {
    const items = [
      b({ id: "ok" }),
      b({ id: "hold", paymentPhase: "requires_action" }),
      b({ id: "failed", paymentPhase: "failed" }),
      b({ id: "extra", status: "completed", paymentPhase: "requires_action" }),
      b({ id: "auth", paymentAuthorizationStatus: "failed", paymentPhase: "pending" }),
    ];
    expect(groupBookings(items).actionNeeded.map((x) => x.id).sort()).toEqual(["auth", "extra", "failed", "hold"]);
  });

  it("drops duplicate ids from overlapping pages", () => {
    const one = b({ id: "same" });
    expect(groupBookings([one, { ...one }]).upcoming).toHaveLength(1);
  });
});

describe("shouldLoadMoreForSegment", () => {
  it("keeps paging while a segment is short", () => {
    expect(shouldLoadMoreForSegment(2, true)).toBe(true);
    expect(shouldLoadMoreForSegment(2, false)).toBe(false);
    expect(shouldLoadMoreForSegment(12, true)).toBe(false);
  });
});

describe("countdown and week grouping", () => {
  const today = "2026-12-03";
  const on = (scheduledDate: string | null) => ({ scheduledDate });

  it("counts calendar days to the booking", () => {
    expect(bookingCountdown("2026-12-03", today)).toEqual({ kind: "today" });
    expect(bookingCountdown("2026-12-04", today)).toEqual({ kind: "tomorrow" });
    expect(bookingCountdown("2026-12-09", today)).toEqual({ kind: "days", days: 6 });
    expect(bookingCountdown("2027-01-02", today)).toEqual({ kind: "days", days: 30 });
    expect(bookingCountdown("2026-12-02", today)).toBeNull();
    expect(bookingCountdown(null, today)).toBeNull();
    expect(daysUntil("not-a-date", today)).toBeNull();
  });

  it("adds headers only when bookings fall on both sides of the week", () => {
    const soon = on("2026-12-05");
    const later = on("2026-12-20");
    expect(upcomingRows([soon], today)).toEqual([{ type: "booking", booking: soon }]);
    expect(upcomingRows([later], today)).toEqual([{ type: "booking", booking: later }]);
    expect(upcomingRows([soon, later], today)).toEqual([
      { type: "header", id: "soon" },
      { type: "booking", booking: soon },
      { type: "header", id: "later" },
      { type: "booking", booking: later },
    ]);
  });

  it("keeps a job that is running past its date on top, and unscheduled ones under later", () => {
    const running = on("2026-12-01");
    const unscheduled = on(null);
    const rows = upcomingRows([running, unscheduled], today);
    expect(rows.map((row) => (row.type === "header" ? row.id : row.booking))).toEqual(["soon", running, "later", unscheduled]);
  });
});
