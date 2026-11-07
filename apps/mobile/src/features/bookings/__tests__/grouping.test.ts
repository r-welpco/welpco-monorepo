import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { groupBookings, shouldLoadMoreForSegment } from "../grouping";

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
