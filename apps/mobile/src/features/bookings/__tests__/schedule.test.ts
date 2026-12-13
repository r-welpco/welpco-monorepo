import {
  formatClock,
  formatTimeRange,
  isLateCancellation,
  showPastDate,
  splitDuration,
  zonedStartMs,
} from "../schedule";

describe("zonedStartMs", () => {
  it("reads wall-clock times in the booking's zone, across DST", () => {
    // Toronto is UTC-4 in summer, UTC-5 in winter.
    expect(new Date(zonedStartMs("2026-07-15", "10:00", "America/Toronto")!).toISOString()).toBe("2026-07-15T14:00:00.000Z");
    expect(new Date(zonedStartMs("2026-12-15", "10:00", "America/Toronto")!).toISOString()).toBe("2026-12-15T15:00:00.000Z");
    expect(new Date(zonedStartMs("2026-12-15", "10:00", "America/Halifax")!).toISOString()).toBe("2026-12-15T14:00:00.000Z");
  });

  it("returns null for malformed input and falls back for unknown zones", () => {
    expect(zonedStartMs(null, "10:00", "America/Toronto")).toBeNull();
    expect(zonedStartMs("2026-12-15", "nope", "America/Toronto")).toBeNull();
    expect(zonedStartMs("2026-12-15", "10:00", "Mars/Olympus")).toBe(new Date(2026, 11, 15, 10, 0).getTime());
  });
});

describe("late cancellation rule", () => {
  const start = Date.parse("2026-12-15T15:00:00.000Z"); // 10:00 Toronto
  const booking = {
    status: "accepted",
    scheduledDate: "2026-12-15",
    scheduledStartTime: "10:00",
    timezoneName: "America/Toronto",
  };
  const hours = (h: number) => start - h * 3_600_000;

  it("warns inside 24 hours of the start", () => {
    expect(isLateCancellation(booking, hours(23.9))).toBe(true);
    expect(isLateCancellation(booking, hours(1))).toBe(true);
    expect(isLateCancellation(booking, hours(0))).toBe(true);
  });

  it("is free 24 hours or more before, and after the start", () => {
    expect(isLateCancellation(booking, hours(24))).toBe(false);
    expect(isLateCancellation(booking, hours(72))).toBe(false);
    expect(isLateCancellation(booking, hours(-1))).toBe(false);
  });

  it("never applies to pending requests or unscheduled bookings", () => {
    expect(isLateCancellation({ ...booking, status: "pending" }, hours(2))).toBe(false);
    expect(isLateCancellation({ ...booking, scheduledStartTime: null }, hours(2))).toBe(false);
  });
});

describe("formatting", () => {
  it("formats clock times per locale", () => {
    expect(formatClock("14:30", "en-CA")).toMatch(/2:30\sp\.m\./);
    expect(formatClock("14:30", "fr-CA")).toMatch(/14\sh\s30/);
    expect(formatClock("bad", "en-CA")).toBeNull();
  });

  it("formats ranges and missing ends", () => {
    expect(formatTimeRange("09:00", "12:00", "en-US")).toMatch(/^9:00\sAM – 12:00\sPM$/);
    expect(formatTimeRange("09:00", null, "en-US")).toMatch(/^9:00\sAM$/);
    expect(formatTimeRange(null, "12:00", "en-US")).toBeNull();
  });

  it("splits durations", () => {
    expect(splitDuration(150)).toEqual({ hours: 2, minutes: 30 });
    expect(splitDuration(45)).toEqual({ hours: 0, minutes: 45 });
    expect(splitDuration(-5)).toEqual({ hours: 0, minutes: 0 });
  });
});

it("labels open requests only after the scheduled day in the service area", () => {
  const booking = {
    scheduledDate: "2026-03-08", scheduledStartTime: "10:00", timezoneName: "America/Toronto", status: "pending",
  };
  const midnight = Date.parse("2026-03-09T04:00:00Z");
  expect(showPastDate(booking, midnight - 1)).toBe(false);
  expect(showPastDate(booking, midnight)).toBe(true);
  expect(showPastDate({ ...booking, status: "accepted" }, midnight)).toBe(true);
  expect(showPastDate({ ...booking, status: "in_progress" }, midnight)).toBe(false);
  expect(showPastDate({ ...booking, scheduledDate: null }, midnight)).toBe(false);
});
