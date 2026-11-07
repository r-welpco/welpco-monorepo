import type { ServiceQuestion } from "@welpco/api-client/services/booking-service";
import { buildAnswerRows, createQuestionCopy, formatServiceAddress, localizeOfferingLabel } from "../answers";

const questions = [
  {
    id: "sq1",
    serviceCategoryId: "cat",
    questionId: "q-pets",
    displayOrder: 2,
    isRequired: false,
    question: { id: "q-pets", type: "BOOLEAN", label: "Are there pets in your space?", displayOrder: 2 },
  },
  {
    id: "sq2",
    serviceCategoryId: "cat",
    questionId: "q-size",
    displayOrder: 1,
    isRequired: true,
    question: {
      id: "q-size",
      type: "CHOICE",
      label: "Approximate yard size",
      displayOrder: 1,
      options: [{ value: "small", label: "Small" }],
    },
  },
] as ServiceQuestion[];

describe("answer rows", () => {
  it("labels answers from the questions, in display order", () => {
    const rows = buildAnswerRows({ "q-pets": true, "q-size": "small" }, questions, createQuestionCopy("en"), "Detail");
    expect(rows).toEqual([
      { key: "q-size", label: "Approximate yard size", value: "Small" },
      { key: "q-pets", label: "Are there pets in your space?", value: "Yes" },
    ]);
  });

  it("translates labels in French and falls back for unknown questions", () => {
    const rows = buildAnswerRows({ "q-pets": false, unknown: 3, empty: "" }, questions, createQuestionCopy("fr"), "Détail");
    expect(rows[0]).toEqual({ key: "q-pets", label: "Y a-t-il des animaux chez vous?", value: expect.any(String) });
    expect(rows[1]).toEqual({ key: "unknown", label: "Détail", value: "3" });
    expect(rows).toHaveLength(2);
  });
});

describe("offering label and address", () => {
  it("localizes each part of the offering label", () => {
    expect(localizeOfferingLabel("Care · Babysitter", { Care: "Soins", Babysitter: "Gardienne / gardien" })).toBe(
      "Soins · Gardienne / gardien",
    );
    expect(localizeOfferingLabel("Care · Unknown", { Care: "Soins" })).toBe("Soins · Unknown");
    expect(localizeOfferingLabel("  ", {})).toBeNull();
  });

  it("formats the booking address record", () => {
    expect(
      formatServiceAddress({ street: "12 King St", city: "Toronto", region: "ON", postalCode: "M5V 1A1", country: "CA" }),
    ).toEqual({ line1: "12 King St", line2: "Toronto, ON M5V 1A1" });
    expect(formatServiceAddress(null)).toEqual({ line1: null, line2: null });
  });
});
