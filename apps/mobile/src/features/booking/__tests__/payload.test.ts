import type { ServiceQuestion } from "@welpco/api-client/services/booking-service";
import { EMPTY_DRAFT, type BookingDraft } from "../draft";
import { buildCreateBookingPayload } from "../payload";

function question(
  id: string,
  type: ServiceQuestion["question"]["type"],
  label: string,
  extra: Partial<ServiceQuestion> = {},
): ServiceQuestion {
  return {
    id: `sq-${id}`,
    serviceCategoryId: "c1",
    questionId: id,
    displayOrder: 1,
    isRequired: true,
    ...extra,
    question: { id, type, label, displayOrder: 1 },
  };
}

const QUESTIONS: ServiceQuestion[] = [
  question("kids", "NUMBER", "Number of children"),
  question("pets", "BOOLEAN", "Any pets?"),
  question("petType", "TEXT", "What kind of pet?", { conditionalLogic: { showIf: { questionId: "pets", value: true } } }),
  // Duplicates of the "When" step: hidden in the form, filled from the schedule.
  question("dateNeeded", "DATE", "Date needed"),
  question("time", "TIME", "Time"),
];

const COMPLETE: BookingDraft = {
  ...EMPTY_DRAFT,
  welperId: "w1",
  offeringId: "o1",
  categoryId: "c1",
  answers: { kids: 2, pets: false, petType: "Cat" },
  date: "2026-11-09",
  startTime: "09:00",
  endTime: "11:30",
  notes: "  Ring twice  ",
  touched: true,
};

// 2026-11-06 12:00 in a UTC-5 zone: getTimezoneOffset() is +300.
const NOW = { getTimezoneOffset: () => 300 } as Date;

describe("buildCreateBookingPayload", () => {
  it("builds the BFF body from a complete draft", () => {
    const payload = buildCreateBookingPayload(COMPLETE, QUESTIONS, null, { now: NOW, timeZone: "America/Toronto" });
    expect(payload).toEqual({
      welperId: "w1",
      offeringId: "o1",
      serviceQuestionCategoryId: "c1",
      answers: { kids: 2, pets: false, dateNeeded: "2026-11-09", time: "09:00" },
      scheduledDate: "2026-11-09",
      scheduledStartTime: "09:00",
      scheduledEndTime: "11:30",
      durationMinutes: 150,
      notes: "Ring twice",
      timezoneOffsetMinutes: -300,
      timezoneName: "America/Toronto",
    });
  });

  it("drops answers to questions hidden by showIf", () => {
    const payload = buildCreateBookingPayload(COMPLETE, QUESTIONS, null, { now: NOW, timeZone: "UTC" });
    expect(payload?.answers).not.toHaveProperty("petType");
    const withPets = buildCreateBookingPayload(
      { ...COMPLETE, answers: { ...COMPLETE.answers, pets: true } },
      QUESTIONS,
      null,
      { now: NOW, timeZone: "UTC" },
    );
    expect(withPets?.answers.petType).toBe("Cat");
  });

  it("sends the promo code with its revision", () => {
    const payload = buildCreateBookingPayload(COMPLETE, QUESTIONS, { code: "WELCOME10", revision: "r3" }, { now: NOW });
    expect(payload).toMatchObject({ promoCode: "WELCOME10", promoRevision: "r3" });
  });

  it("omits empty notes and never sends an address", () => {
    const payload = buildCreateBookingPayload({ ...COMPLETE, notes: "   " }, QUESTIONS, null, { now: NOW });
    expect(payload).not.toHaveProperty("notes");
    expect(payload).not.toHaveProperty("address");
    expect(payload).not.toHaveProperty("promoCode");
  });

  it("uses the device's zone and offset by default", () => {
    const payload = buildCreateBookingPayload(COMPLETE, QUESTIONS, null);
    expect(payload?.timezoneOffsetMinutes).toBe(-new Date().getTimezoneOffset());
    expect(payload?.timezoneName).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("returns null while the draft is incomplete", () => {
    expect(buildCreateBookingPayload({ ...COMPLETE, categoryId: null }, QUESTIONS, null)).toBeNull();
    expect(buildCreateBookingPayload({ ...COMPLETE, date: null }, QUESTIONS, null)).toBeNull();
    expect(buildCreateBookingPayload({ ...COMPLETE, endTime: "08:00" }, QUESTIONS, null)).toBeNull();
  });
});
