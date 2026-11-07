import type { ReactNode } from "react";
import { getLocales } from "expo-localization";
import { IntlProvider } from "use-intl";
import webEn from "./messages/web/en.json";
import webFr from "./messages/web/fr.json";
import mobileEn from "./messages/mobile/en.json";
import mobileFr from "./messages/mobile/fr.json";

export { useLocale, useTranslations } from "use-intl";

export type AppLocale = "en" | "fr";

/**
 * Web copy (synced by `scripts/sync-mobile-messages.mjs`) plus the app-only
 * `mobile` namespace. Top-level namespaces don't overlap.
 */
const MESSAGES = {
  en: { ...webEn, ...mobileEn },
  fr: { ...webFr, ...mobileFr },
} as const;

export type Messages = (typeof MESSAGES)["en"];

/** French when the device's preferred language is French; English otherwise. */
export function deviceLocale(): AppLocale {
  return getLocales()[0]?.languageCode === "fr" ? "fr" : "en";
}

/** Region-qualified tag for date formatting, e.g. "fr-CA". */
export function dateLocale(locale: AppLocale): string {
  const region = getLocales()[0]?.regionCode ?? "CA";
  return `${locale}-${region}`;
}

export function I18nProvider({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  return (
    <IntlProvider
      locale={locale}
      messages={MESSAGES[locale]}
      timeZone="America/Toronto"
      onError={(error) => {
        // A missing key falls back to the key path; flag it during development.
        if (__DEV__) console.warn(`[i18n] ${error.message}`);
      }}
    >
      {children}
    </IntlProvider>
  );
}
