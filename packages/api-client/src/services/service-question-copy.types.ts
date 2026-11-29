import type { ServiceQuestion } from "./booking-service";

/**
 * Translator for CMS service-question copy (English strings from the BFF →
 * the user's locale). Each app builds one from its own i18n setup.
 */
export type ServiceQuestionCopy = {
  translateLabel: (english: string) => string;
  translatePlaceholder: (english: string | null | undefined) => string | undefined;
  translateHelpText: (english: string | null | undefined) => string | undefined;
  translateOptionLabel: (english: string) => string;
  translateQuestion: (
    question: ServiceQuestion["question"],
  ) => ServiceQuestion["question"];
};
