import type { PublicServiceOffering } from "@welpco/api-client";
import type { ServiceQuestion } from "@welpco/api-client/services/booking-service";
import {
  answerIssue,
  autoCategoryFor,
  autoOfferingFor,
  categoryOptionsFor,
  hasServiceStepErrors,
  validateServiceStep,
  visibleQuestions,
} from "../service-step";

const offering = (id: string, subcategories?: Array<{ id: string; name: string }>): PublicServiceOffering => ({
  id,
  serviceCategoryId: `cat-${id}`,
  categoryName: "Care",
  subcategories,
  serviceDescription: "",
  hourlyRate: 30,
  experienceYears: 2,
});

function q(
  id: string,
  type: ServiceQuestion["question"]["type"],
  extra: Partial<ServiceQuestion> & { rules?: ServiceQuestion["question"]["validationRules"]; options?: string[] } = {},
): ServiceQuestion {
  const { rules, options, ...rest } = extra;
  return {
    id: `sq-${id}`,
    serviceCategoryId: "c",
    questionId: id,
    displayOrder: rest.displayOrder ?? 1,
    isRequired: true,
    ...rest,
    question: {
      id,
      type,
      label: id,
      displayOrder: 1,
      validationRules: rules,
      options: options?.map((v) => ({ value: v, label: v })),
    },
  };
}

describe("service types", () => {
  it("uses subcategories, or the offering's own category", () => {
    expect(categoryOptionsFor(offering("o1"))).toEqual([{ id: "cat-o1", name: "Care" }]);
    expect(categoryOptionsFor(offering("o1", [{ id: "s1", name: "Babysitter" }]))).toEqual([{ id: "s1", name: "Babysitter" }]);
    expect(categoryOptionsFor(null)).toEqual([]);
  });

  it("picks the only option, keeps a valid choice, otherwise waits", () => {
    const two = offering("o1", [
      { id: "s1", name: "A" },
      { id: "s2", name: "B" },
    ]);
    expect(autoCategoryFor(offering("o1"), null)).toBe("cat-o1");
    expect(autoCategoryFor(two, null)).toBeNull();
    expect(autoCategoryFor(two, "s2")).toBe("s2");
    expect(autoCategoryFor(two, "gone")).toBeNull();
  });

  it("preselects an offering only when it's still offered or the only one", () => {
    const offerings = [offering("o1"), offering("o2")];
    expect(autoOfferingFor(offerings, "o2")).toBe("o2");
    expect(autoOfferingFor(offerings, "missing")).toBeNull();
    expect(autoOfferingFor([offering("o1")], null)).toBe("o1");
    expect(autoOfferingFor(undefined, "o9")).toBe("o9");
  });
});

describe("service step validation", () => {
  const questions = [
    q("kids", "NUMBER", { rules: { min: 1, max: 6 }, displayOrder: 1 }),
    q("size", "CHOICE", { options: ["small", "large"], displayOrder: 2 }),
    q("pets", "BOOLEAN", { displayOrder: 3 }),
    q("petName", "TEXT", { displayOrder: 4, conditionalLogic: { showIf: { questionId: "pets", value: true } } }),
    q("notes", "TEXT", { displayOrder: 5, isRequired: false }),
    q("dateNeeded", "DATE", { displayOrder: 6 }),
  ];
  questions[5]!.question.label = "Date needed";

  it("hides showIf and schedule-duplicate questions", () => {
    expect(visibleQuestions(questions, { pets: false }).map((s) => s.question.id)).toEqual(["kids", "size", "pets", "notes"]);
    expect(visibleQuestions(questions, { pets: true }).map((s) => s.question.id)).toContain("petName");
  });

  it("explains why an answer is rejected", () => {
    expect(answerIssue(questions[0]!, undefined)).toBe("required");
    expect(answerIssue(questions[0]!, "")).toBe("required");
    expect(answerIssue(questions[0]!, 0)).toBe("min");
    expect(answerIssue(questions[0]!, 9)).toBe("max");
    expect(answerIssue(questions[0]!, "3")).toBe("invalid");
    expect(answerIssue(questions[0]!, 3)).toBeNull();
    expect(answerIssue(questions[1]!, "medium")).toBe("invalid");
    expect(answerIssue(questions[2]!, false)).toBeNull();
    expect(answerIssue(questions[4]!, undefined)).toBeNull();
  });

  it("collects every problem on continue", () => {
    const errors = validateServiceStep({ offeringId: null, categoryId: null, questions, answers: { pets: true } });
    expect(errors).toEqual({
      offering: "required",
      category: "required",
      answers: { kids: "required", size: "required", petName: "required" },
    });
    expect(hasServiceStepErrors(errors)).toBe(true);
  });

  it("passes a complete step", () => {
    const errors = validateServiceStep({
      offeringId: "o1",
      categoryId: "c1",
      questions,
      answers: { kids: 2, size: "large", pets: false },
    });
    expect(hasServiceStepErrors(errors)).toBe(false);
  });
});
