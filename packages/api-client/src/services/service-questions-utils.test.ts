import { expect, it } from "vitest";
import type { ServiceQuestion } from "./booking-service";
import { buildBookingAnswerRows } from "./service-questions-utils";

it("hides old appointment answers while retaining service times and legacy details", () => {
  const field = (id: string, type: "DATE" | "TIME", label: string): ServiceQuestion => ({
    id, questionId: id, serviceCategoryId: "pets", displayOrder: 0, isRequired: true,
    question: { id, type, label, displayOrder: 0 },
  });
  const questions = [field("d", "DATE", "Date needed"), field("t", "TIME", "Time"), field("meal", "TIME", "Feeding time")];
  const answers = { d: "2026-12-20", t: "10:00", meal: "12:30", other: "dog" };
  const booking = { scheduledDate: "2026-12-22", scheduledStartTime: "13:00", answers };
  const keys = (date: string | null) => buildBookingAnswerRows({ ...booking, scheduledDate: date }, questions, "Other")
    .map(row => row.key);
  expect(keys(booking.scheduledDate)).toEqual(["meal", "other"]);
  expect(keys(null)).toEqual(["d", "t", "meal", "other"]);
});
