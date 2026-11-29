import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { canCheckInNow, checkInOpensAt, checkInWindow, minutesUntil } from "../check-in";

type B = Parameters<typeof checkInWindow>[0];

function booking(overrides: Partial<BookingItem> = {}): B {
  return {
    status: "accepted",
    availableActions: ["cancel"],
    checkInAvailableAt: null,
    scheduledDate: "2026-11-12",
    scheduledStartTime: "14:00",
    timezoneName: "America/Toronto",
    ...overrides,
  } as B;
}

// 14:00 in Toronto on Nov 12 (EST) is 19:00 UTC; check-in opens at 18:00 UTC.
const OPENS = Date.parse("2026-11-12T18:00:00Z");

describe("check-in window", () => {
  it("opens 60 minutes before the start in the job's zone", () => {
    expect(checkInOpensAt(booking())).toBe(OPENS);
  });

  it("prefers the BFF's checkInAvailableAt", () => {
    expect(checkInOpensAt(booking({ checkInAvailableAt: "2026-11-12T17:30:00Z" }))).toBe(Date.parse("2026-11-12T17:30:00Z"));
  });

  it("flips from later to open at the exact minute", () => {
    expect(checkInWindow(booking(), OPENS - 1)).toEqual({ state: "opensLater", opensAt: OPENS });
    expect(checkInWindow(booking(), OPENS)).toEqual({ state: "open" });
    expect(canCheckInNow(booking(), OPENS + 60_000)).toBe(true);
  });

  it("trusts availableActions when the BFF already offers check-in", () => {
    expect(checkInWindow(booking({ availableActions: ["cancel", "check-in"] }), OPENS - 3_600_000)).toEqual({ state: "open" });
  });

  it("is unavailable without a schedule, and null unless accepted", () => {
    expect(checkInWindow(booking({ scheduledDate: null, scheduledStartTime: null }), OPENS)).toEqual({ state: "unavailable" });
    expect(checkInWindow(booking({ status: "pending" }), OPENS)).toBeNull();
    expect(canCheckInNow(booking({ status: "in_progress" }), OPENS)).toBe(false);
  });

  it("counts minutes up, never below zero", () => {
    expect(minutesUntil(OPENS, OPENS - 61_000)).toBe(2);
    expect(minutesUntil(OPENS, OPENS - 1_000)).toBe(1);
    expect(minutesUntil(OPENS, OPENS + 5_000)).toBe(0);
  });
});
