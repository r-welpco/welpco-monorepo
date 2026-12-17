import { expect, it } from "vitest";
import { bookingSearch } from "./booking-search";

const now = new Date(2026, 11, 16, 12);
const visit = { date: "2026-12-21", startTime: "09:00", endTime: "11:00" };

it("preserves an editable future window and only a normalized postal code", () => {
  expect(bookingSearch({ ...visit, postalCode: "h2x1y4" }, now)).toEqual({ ...visit, postalCode: "H2X 1Y4" });
});

it("drops an expired day, invalid dates and malformed areas", () => {
  for (const date of ["2026-12-15", "2027-02-29", "unknown"]) {
    expect(bookingSearch({ ...visit, date, postalCode: "invalid" }, now)).toEqual({});
  }
});

it("keeps the day alone for an elapsed, incomplete, reversed or unbookable window", () => {
  for (const endTime of [undefined, "09:30", "08:00", "22:00", "12:60"]) {
    expect(bookingSearch({ ...visit, endTime }, now)).toEqual({ date: visit.date });
  }
  expect(bookingSearch({ ...visit, date: "2026-12-16" }, now)).toEqual({ date: "2026-12-16" });
});
