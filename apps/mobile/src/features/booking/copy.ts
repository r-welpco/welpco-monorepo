import { useCallback, useMemo } from "react";
import { useMessages } from "use-intl";
import type { ServiceQuestion } from "@welpco/api-client/services/booking-service";
import type { ServiceQuestionCopy } from "@welpco/api-client/services/service-question-copy.types";
import frServiceQuestionCopy from "@/i18n/messages/web/service-question-copy.fr.json";
import { useLocale, useTranslations } from "@/i18n";

/** CMS question copy keyed by the exact English strings from the BFF (synced from web). */
export interface ServiceQuestionCopyMaps {
  labels: Record<string, string>;
  placeholders: Record<string, string>;
  helpTexts: Record<string, string>;
  optionLabels: Record<string, string>;
}

const FR_MAPS = frServiceQuestionCopy as ServiceQuestionCopyMaps;

function pick(english: string | null | undefined, map: Record<string, string> | undefined): string | undefined {
  if (english == null || english === "") return undefined;
  return map?.[english] ?? english;
}

/** Same translator as web (`apps/web/lib/i18n/service-question-copy.ts`); English passes through. */
export function createServiceQuestionCopy(maps: ServiceQuestionCopyMaps | undefined): ServiceQuestionCopy {
  const translateLabel = (english: string) => pick(english, maps?.labels) ?? english;
  const translatePlaceholder = (english: string | null | undefined) => pick(english, maps?.placeholders);
  const translateHelpText = (english: string | null | undefined) => pick(english, maps?.helpTexts);
  const translateOptionLabel = (english: string) => pick(english, maps?.optionLabels) ?? english;
  const translateQuestion = (question: ServiceQuestion["question"]): ServiceQuestion["question"] => ({
    ...question,
    label: translateLabel(question.label),
    placeholder: question.placeholder ? (translatePlaceholder(question.placeholder) ?? question.placeholder) : question.placeholder,
    helpText: question.helpText ? (translateHelpText(question.helpText) ?? question.helpText) : question.helpText,
    options: question.options?.map((opt) => ({ ...opt, label: translateOptionLabel(opt.label) })),
  });
  return { translateLabel, translatePlaceholder, translateHelpText, translateOptionLabel, translateQuestion };
}

export function useServiceQuestionCopy(): ServiceQuestionCopy {
  const locale = useLocale();
  return useMemo(() => createServiceQuestionCopy(locale === "fr" ? FR_MAPS : undefined), [locale]);
}

/** Taxonomy name (English, from the BFF) → localized label, via `auth.register.categoryNames`. */
export function useCategoryDisplayName(): (englishName: string) => string {
  const locale = useLocale();
  const messages = useMessages() as { auth?: { register?: { categoryNames?: Record<string, string> } } };
  const map = messages.auth?.register?.categoryNames;
  return useCallback(
    (englishName: string) => (locale === "en" ? englishName : (map?.[englishName] ?? englishName)),
    [locale, map],
  );
}

/** "2h", "1h 30m", "45m" with the synced web templates (`dashboard.bookingNew.duration*`). */
export function useFormatDuration(): (minutes: number) => string {
  const t = useTranslations("dashboard.bookingNew");
  return useCallback(
    (minutes: number) => {
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      if (hours === 0) return t("durationMinutes", { minutes: rest });
      if (rest === 0) return t("durationHours", { hours });
      return t("durationHoursMinutes", { hours, minutes: rest });
    },
    [t],
  );
}
