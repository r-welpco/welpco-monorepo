/**
 * "Your answers" on booking detail: labels come from the offering category's
 * service questions when they load (translated with the synced French CMS
 * copy), otherwise a generic label with the raw value.
 */
import type { BookingItem, ServiceQuestion } from "@welpco/api-client/services/booking-service";
import type { ServiceQuestionCopy } from "@welpco/api-client/services/service-question-copy.types";
import {
  formatAnswerDisplayValue,
  isGlobalScheduleDuplicateQuestion,
} from "@welpco/api-client/services/service-questions-utils";
import frCopy from "@/i18n/messages/web/service-question-copy.fr.json";

interface CopyMaps {
  labels: Record<string, string>;
  placeholders: Record<string, string>;
  helpTexts: Record<string, string>;
  optionLabels: Record<string, string>;
}

const FR_MAPS = frCopy as CopyMaps;

/** CMS question copy for the locale (English strings from the BFF → French), same as web. */
export function createQuestionCopy(locale: string): ServiceQuestionCopy {
  const maps = locale.startsWith("fr") ? FR_MAPS : null;
  const pick = (english: string | null | undefined, map: Record<string, string> | undefined) =>
    english ? (maps && map ? (map[english] ?? english) : english) : undefined;
  const translateLabel = (english: string) => pick(english, maps?.labels) ?? english;
  const translatePlaceholder = (english: string | null | undefined) => pick(english, maps?.placeholders);
  const translateHelpText = (english: string | null | undefined) => pick(english, maps?.helpTexts);
  const translateOptionLabel = (english: string) => pick(english, maps?.optionLabels) ?? english;
  return {
    translateLabel,
    translatePlaceholder,
    translateHelpText,
    translateOptionLabel,
    translateQuestion: (question) => ({
      ...question,
      label: translateLabel(question.label),
      options: question.options?.map((o) => ({ ...o, label: translateOptionLabel(o.label) })),
    }),
  };
}

export interface AnswerRow {
  key: string;
  label: string;
  value: string;
}

/**
 * One row per stored answer, in the questions' display order. Answers may be
 * keyed by `question.id` or by the service question's `questionId`.
 */
export function buildAnswerRows(
  answers: BookingItem["answers"] | null | undefined,
  questions: readonly ServiceQuestion[],
  copy: ServiceQuestionCopy,
  fallbackLabel: string,
): AnswerRow[] {
  if (!answers) return [];
  const byKey = new Map<string, ServiceQuestion>();
  for (const sq of questions) {
    byKey.set(sq.question.id, sq);
    if (sq.questionId) byKey.set(sq.questionId, sq);
  }
  const order = (key: string) => byKey.get(key)?.displayOrder ?? Number.MAX_SAFE_INTEGER;

  return Object.entries(answers)
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "")
    // The booking's own date and time are shown in "When"; skip the hidden
    // schedule-duplicate questions the BFF stores alongside the answers.
    .filter(([key]) => {
      const sq = byKey.get(key);
      return !(sq && isGlobalScheduleDuplicateQuestion(sq.question));
    })
    .sort(([a], [b]) => order(a) - order(b))
    .map(([key, value]) => {
      const sq = byKey.get(key);
      if (sq) {
        return {
          key,
          label: copy.translateLabel(sq.question.label),
          value: formatAnswerDisplayValue(sq.question, value, copy),
        };
      }
      const raw =
        typeof value === "boolean" ? copy.translateOptionLabel(value ? "Yes" : "No") : String(value);
      return { key, label: fallbackLabel, value: raw };
    });
}

/**
 * The BFF's English offering label ("Care · Babysitter") in the user's
 * language, using the synced category names; unknown parts stay as sent.
 */
export function localizeOfferingLabel(
  label: string | null | undefined,
  categoryNames: Record<string, string> | null | undefined,
): string | null {
  const trimmed = label?.trim();
  if (!trimmed) return null;
  if (!categoryNames) return trimmed;
  return trimmed
    .split(" · ")
    .map((part) => categoryNames[part.trim()] ?? part.trim())
    .join(" · ");
}

/** Single-line service address from the booking's address record (street, city, region, postal code). */
export function formatServiceAddress(address: Record<string, string> | null | undefined): {
  line1: string | null;
  line2: string | null;
} {
  if (!address) return { line1: null, line2: null };
  const street = address.street ?? address.streetAddress ?? address.line1 ?? null;
  const cityLine = [address.city, [address.region ?? address.stateProvince, address.postalCode ?? address.zipPostalCode]
    .filter(Boolean)
    .join(" ")]
    .filter(Boolean)
    .join(", ");
  return { line1: street?.trim() || null, line2: cityLine.trim() || null };
}
