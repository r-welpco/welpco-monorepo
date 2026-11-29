import { describe, expect, it } from "vitest";
import { CANADIAN_PROVINCES, CANADIAN_PROVINCE_CODES, createAddressSchema } from "./address";
import { createBookingTimesSchema, type BookingTimesMessages } from "./booking";
import { createDisputeSchema, DISPUTE_CATEGORIES } from "./dispute";
import { fieldErrors } from "./format";
import { createReviewSchema } from "./review";

function errorsOf(result: { success: boolean; error?: import("zod").ZodError }) {
  return result.success || !result.error ? {} : fieldErrors(result.error);
}

describe("createAddressSchema", () => {
  const schema = createAddressSchema({
    streetRequired: "streetRequired",
    cityRequired: "cityRequired",
    provinceRequired: "provinceRequired",
    postalInvalid: "postalInvalid",
  });
  const valid = { streetAddress: "123 Main St", city: "Toronto", stateProvince: "ON", zipPostalCode: "M5V 2T6" };

  it("accepts a Canadian address in any postal format", () => {
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, zipPostalCode: "m5v2t6" }).success).toBe(true);
    expect(schema.safeParse({ ...valid, zipPostalCode: "M5V-2T6", country: "CA" }).success).toBe(true);
  });

  it("reports each invalid field", () => {
    expect(
      errorsOf(schema.safeParse({ streetAddress: "1 A", city: "T", stateProvince: "Ontario", zipPostalCode: "90210" })),
    ).toEqual({
      streetAddress: "streetRequired",
      city: "cityRequired",
      stateProvince: "provinceRequired",
      zipPostalCode: "postalInvalid",
    });
  });

  it("exports the 13 provinces and territories", () => {
    expect(CANADIAN_PROVINCES).toHaveLength(13);
    expect(CANADIAN_PROVINCE_CODES.has("QC")).toBe(true);
    expect(CANADIAN_PROVINCE_CODES.has("XX")).toBe(false);
  });
});

describe("createBookingTimesSchema", () => {
  const m: BookingTimesMessages = {
    dateRequired: "dateRequired",
    dateInvalid: "dateInvalid",
    datePast: "datePast",
    startTimeRequired: "startTimeRequired",
    endTimeRequired: "endTimeRequired",
    timeInvalid: "timeInvalid",
    endBeforeStart: "endBeforeStart",
    durationTooShort: "durationTooShort",
    durationTooLong: "durationTooLong",
  };
  // 23:30 local on Nov 6 — UTC may already be Nov 7, but "today" stays Nov 6.
  const schema = createBookingTimesSchema(m, { now: () => new Date(2026, 10, 6, 23, 30) });
  const valid = { scheduledDate: "2026-11-06", startTime: "09:00", endTime: "10:00" };

  it("accepts today (local) and 1–12 h windows", () => {
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, startTime: "08:00", endTime: "20:00" }).success).toBe(true);
  });

  it("validates the date", () => {
    expect(errorsOf(schema.safeParse({ ...valid, scheduledDate: "" }))).toEqual({ scheduledDate: "dateRequired" });
    expect(errorsOf(schema.safeParse({ ...valid, scheduledDate: "2026-02-30" }))).toEqual({ scheduledDate: "dateInvalid" });
    expect(errorsOf(schema.safeParse({ ...valid, scheduledDate: "2026-11-05" }))).toEqual({ scheduledDate: "datePast" });
  });

  it("validates times and duration", () => {
    expect(errorsOf(schema.safeParse({ ...valid, startTime: "" }))).toEqual({ startTime: "startTimeRequired" });
    expect(errorsOf(schema.safeParse({ ...valid, startTime: "9:00" }))).toEqual({ startTime: "timeInvalid" });
    expect(errorsOf(schema.safeParse({ ...valid, endTime: "24:00" }))).toEqual({ endTime: "timeInvalid" });
    expect(errorsOf(schema.safeParse({ ...valid, endTime: "09:00" }))).toEqual({ endTime: "endBeforeStart" });
    expect(errorsOf(schema.safeParse({ ...valid, endTime: "08:00" }))).toEqual({ endTime: "endBeforeStart" });
    expect(errorsOf(schema.safeParse({ ...valid, endTime: "09:45" }))).toEqual({ endTime: "durationTooShort" });
    expect(errorsOf(schema.safeParse({ ...valid, startTime: "08:00", endTime: "20:15" }))).toEqual({
      endTime: "durationTooLong",
    });
  });
});

describe("createReviewSchema", () => {
  const schema = createReviewSchema({
    ratingRequired: "ratingRequired",
    commentMin: "At least {min}",
    commentMax: "At most {max}",
  });

  it("accepts a rating with an empty or long-enough comment", () => {
    expect(schema.safeParse({ rating: 5, comment: "" }).success).toBe(true);
    expect(schema.safeParse({ rating: 1, comment: "   " }).success).toBe(true);
    expect(schema.safeParse({ rating: 3, comment: "Great job, thanks!" }).success).toBe(true);
  });

  it("requires an integer rating from 1 to 5", () => {
    for (const rating of [0, 6, 2.5]) {
      expect(errorsOf(schema.safeParse({ rating, comment: "" }))).toEqual({ rating: "ratingRequired" });
    }
    expect(errorsOf(schema.safeParse({ comment: "" }))).toEqual({ rating: "ratingRequired" });
  });

  it("checks the trimmed comment length", () => {
    expect(errorsOf(schema.safeParse({ rating: 4, comment: "  too short  " }))).toEqual({ comment: "At least 10" });
    expect(errorsOf(schema.safeParse({ rating: 4, comment: "x".repeat(2001) }))).toEqual({ comment: "At most 2000" });
  });
});

describe("createDisputeSchema", () => {
  const schema = createDisputeSchema({
    subjectMin: "Subject min {min}",
    subjectMax: "Subject max {max}",
    categoryRequired: "categoryRequired",
    descriptionMax: "Description max {max}",
  });
  const valid = { subject: "Welper was late", category: "quality" as const };

  it("accepts a valid report and trims the subject", () => {
    expect(schema.parse({ ...valid, subject: "  Late arrival  " }).subject).toBe("Late arrival");
    expect(schema.safeParse({ ...valid, description: "Details" }).success).toBe(true);
  });

  it("validates subject, category and description", () => {
    expect(errorsOf(schema.safeParse({ ...valid, subject: "  abc   " }))).toEqual({ subject: "Subject min 5" });
    expect(errorsOf(schema.safeParse({ ...valid, subject: "x".repeat(256) }))).toEqual({ subject: "Subject max 255" });
    expect(errorsOf(schema.safeParse({ ...valid, category: "refund" }))).toEqual({ category: "categoryRequired" });
    expect(errorsOf(schema.safeParse({ ...valid, category: undefined }))).toEqual({ category: "categoryRequired" });
    expect(errorsOf(schema.safeParse({ ...valid, description: "x".repeat(5001) }))).toEqual({
      description: "Description max 5000",
    });
  });

  it("exports the BFF categories", () => {
    expect(DISPUTE_CATEGORIES).toEqual(["no_show", "quality", "overcharge", "safety", "other"]);
  });
});
