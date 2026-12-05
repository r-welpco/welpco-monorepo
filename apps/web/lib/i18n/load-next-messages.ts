import type { AbstractIntlMessages } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { loadMessages } from "@/lib/i18n/load-messages";
import { nextMessages } from "@/messages/next";

/**
 * Messages for the redesigned dashboard: the shared catalogue plus the strings
 * that exist only in the new screens, under a `next` namespace.
 */
export async function loadNextMessages(locale: Locale): Promise<AbstractIntlMessages> {
  const base = await loadMessages(locale);
  return { ...base, next: nextMessages[locale] } as unknown as AbstractIntlMessages;
}
