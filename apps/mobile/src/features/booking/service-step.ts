import type { PublicServiceOffering } from "@welpco/api-client";
import type { ServiceQuestion } from "@welpco/api-client/services/booking-service";
import {
  getVisibleServiceQuestions,
  isAnswerValidForQuestion,
  matchesQuestionType,
} from "@welpco/api-client/services/service-questions-utils";
import type { AnswerValue, Answers } from "./draft";

export interface CategoryOption {
  id: string;
  /** English taxonomy name from the BFF; localize for display. */
  name: string;
}

/**
 * Service types for an offering, same rule as web: its subcategories, or
 * the offering's own category when it has none.
 */
export function categoryOptionsFor(offering: PublicServiceOffering | null | undefined): CategoryOption[] {
  if (!offering) return [];
  if (offering.subcategories && offering.subcategories.length > 0) {
    return offering.subcategories.map((s) => ({ id: s.id, name: s.name }));
  }
  return [{ id: offering.serviceCategoryId, name: offering.categoryName }];
}

/**
 * The service type the app should pick on its own: keep a valid current
 * choice, take the only option, otherwise leave it to the customer.
 */
export function autoCategoryFor(
  offering: PublicServiceOffering | null | undefined,
  currentCategoryId: string | null,
): string | null {
  const options = categoryOptionsFor(offering);
  if (currentCategoryId && options.some((o) => o.id === currentCategoryId)) return currentCategoryId;
  return options.length === 1 ? options[0]!.id : null;
}

/** The offering the app should pick on its own (preselected and still offered, or the only one). */
export function autoOfferingFor(
  offerings: readonly PublicServiceOffering[] | null | undefined,
  currentOfferingId: string | null,
): string | null {
  if (!offerings) return currentOfferingId;
  if (currentOfferingId && offerings.some((o) => o.id === currentOfferingId)) return currentOfferingId;
  return offerings.length === 1 ? offerings[0]!.id : null;
}

/** Questions to render: sorted, `showIf` applied, schedule duplicates hidden (same as web). */
export function visibleQuestions(questions: ServiceQuestion[] | undefined, answers: Answers): ServiceQuestion[] {
  return questions ? getVisibleServiceQuestions(questions, answers, { hideScheduleDuplicates: true }) : [];
}

export type AnswerIssue = "required" | "invalid" | "min" | "max";

function isEmpty(value: AnswerValue | undefined): boolean {
  return value === undefined || (typeof value === "string" && value.trim() === "");
}

/** Why an answer can't be sent, or null when it's fine. */
export function answerIssue(sq: ServiceQuestion, value: AnswerValue | undefined): AnswerIssue | null {
  if (isAnswerValidForQuestion(sq, value)) return null;
  if (isEmpty(value)) return "required";
  if (matchesQuestionType(sq.question.type, "NUMBER") && typeof value === "number") {
    const rules = sq.question.validationRules;
    if (rules?.min !== undefined && value < rules.min) return "min";
    if (rules?.max !== undefined && value > rules.max) return "max";
  }
  return "invalid";
}

export interface ServiceStepErrors {
  offering?: "required";
  category?: "required";
  answers: Record<string, AnswerIssue>;
}

export function validateServiceStep(input: {
  offeringId: string | null;
  categoryId: string | null;
  questions: ServiceQuestion[];
  answers: Answers;
}): ServiceStepErrors {
  const errors: ServiceStepErrors = { answers: {} };
  if (!input.offeringId) errors.offering = "required";
  if (!input.categoryId) errors.category = "required";
  for (const sq of visibleQuestions(input.questions, input.answers)) {
    const issue = answerIssue(sq, input.answers[sq.question.id]);
    if (issue) errors.answers[sq.question.id] = issue;
  }
  return errors;
}

export function hasServiceStepErrors(errors: ServiceStepErrors): boolean {
  return !!errors.offering || !!errors.category || Object.keys(errors.answers).length > 0;
}
