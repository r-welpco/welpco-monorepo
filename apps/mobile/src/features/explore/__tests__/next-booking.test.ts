import { pickNextUpcomingBooking } from "../next-booking";

const now = new Date(2026, 10, 6, 10, 0); // Nov 6, 2026 (local)

function booking(id: string, status: string, scheduledDate: string | null, scheduledStartTime: string | null = "09:00") {
  return { id, status, scheduledDate, scheduledStartTime };
}

describe("pickNextUpcomingBooking", () => {
  it("promotes the next request at the end of the current slot", () => {
    const elapsed = { ...booking("early", "accepted", "2026-11-06"), scheduledEndTime: "10:00" };
    const next = booking("later", "pending", "2026-11-06", "11:00");
    expect(pickNextUpcomingBooking([elapsed, next], now)).toBe(next);
  });

  it("returns null when nothing is upcoming", () => {
    expect(pickNextUpcomingBooking([booking("a", "completed", "2026-11-10")], now)).toBeNull();
    expect(pickNextUpcomingBooking([], now)).toBeNull();
  });

  it("prefers a booking in progress", () => {
    const next = pickNextUpcomingBooking(
      [booking("a", "accepted", "2026-11-06", "08:00"), booking("b", "in_progress", "2026-11-06", "12:00")],
      now,
    );
    expect(next?.id).toBe("b");
  });

  it("picks the earliest date and time from today on", () => {
    const next = pickNextUpcomingBooking(
      [
        booking("later", "accepted", "2026-11-09", "09:00"),
        booking("soon-late", "pending", "2026-11-07", "15:00"),
        booking("soon-early", "pending", "2026-11-07", "08:30"),
      ],
      now,
    );
    expect(next?.id).toBe("soon-early");
  });

  it("skips stale pending or accepted bookings whose date has passed", () => {
    const next = pickNextUpcomingBooking(
      [booking("stale", "pending", "2026-11-01"), booking("today", "accepted", "2026-11-06", "18:00")],
      now,
    );
    expect(next?.id).toBe("today");
  });
});
