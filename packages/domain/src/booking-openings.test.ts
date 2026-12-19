import { describe, expect, it } from "vitest";
import { visitOptions, openingRangeStart } from "./booking-openings";

const now = Date.parse("2027-01-04T14:00:00Z");
const openings = {
  zone: "America/Toronto", flexible: false,
  days: [
    { date: "2027-01-04", windows: [{ startTime: "08:00", endTime: "11:00" }, { startTime: "12:00", endTime: "15:00" }] },
    { date: "2027-01-05", windows: [] },
    { date: "2027-01-06", windows: [{ startTime: "08:30", endTime: "13:30" }] },
  ],
};

describe("customer scheduling", () => {
  it("clips chips and typed times at the last covered start in the service zone", () => {
    const latest = Date.parse("2027-01-04T18:00:00Z");
    const { day, days } = visitOptions(openings, "2027-01-04", "13:00", 60, now, latest);
    expect(day?.fits).toBe(true);
    expect(day?.starts).toEqual(["09:15", "10:00", "12:00", "13:00"]);
    expect(days[2]?.starts).toEqual([]);
    expect(visitOptions(openings, "2027-01-04", "13:01", 60, now, latest).day?.fits).toBe(false);
  });
  it("removes past times and preserves both edges of a booked hour", () => {
    const { day } = visitOptions(openings, "2027-01-04", "11:00", 60, now);
    expect(day?.fits).toBe(false);
    expect(day?.nearest).toBe("12:00");
    expect(day?.starts).toEqual(["09:15", "10:00", "12:00", "13:00", "14:00"]);
  });
  it("checks the full duration and suggests a day after time off", () => {
    const { day, next } = visitOptions(openings, "2027-01-04", "10:00", 240, now);
    expect(day?.starts).toEqual([]);
    expect(next?.date).toBe("2027-01-06");
    expect(next?.starts).toEqual(["08:30", "09:00", "09:30"]);
  });
  it("keeps custom minutes without allowing a spill into the next booking", () => {
    expect(visitOptions(openings, "2027-01-04", "09:37", 83, now).day?.fits).toBe(true);
    expect(visitOptions(openings, "2027-01-04", "09:37", 84, now).day?.fits).toBe(false);
  });
  it("loads a new range for a date beyond the two-week strip", () => {
    expect(openingRangeStart("2027-01-01", "2027-01-14")).toBe("2027-01-01");
    expect(openingRangeStart("2027-01-01", "2027-01-15")).toBe("2027-01-15");
  });
  it("never suggests a nonexistent hour during the spring change", () => {
    const date = "2027-03-14";
    const data = { ...openings, days: [{ date, windows: [{ startTime: "00:00", endTime: "05:00" }] }] };
    expect(visitOptions(data, date, "02:00", 60, now).day?.starts).toEqual(["00:00", "03:00", "04:00"]);
  });
});
