import type { ReactNode } from "react";
import { getLocales } from "expo-localization";
import { IntlProvider } from "use-intl";
import webEn from "./messages/web/en.json";
import webFr from "./messages/web/fr.json";
import mobileEn from "./messages/mobile/en.json";
import mobileFr from "./messages/mobile/fr.json";
import shellEn from "./messages/mobile/features/shell.en.json";
import shellFr from "./messages/mobile/features/shell.fr.json";
import exploreEn from "./messages/mobile/features/explore.en.json";
import exploreFr from "./messages/mobile/features/explore.fr.json";
import welperEn from "./messages/mobile/features/welper.en.json";
import welperFr from "./messages/mobile/features/welper.fr.json";
import bookingEn from "./messages/mobile/features/booking.en.json";
import bookingFr from "./messages/mobile/features/booking.fr.json";
import bookingsEn from "./messages/mobile/features/bookings.en.json";
import bookingsFr from "./messages/mobile/features/bookings.fr.json";
import paymentsEn from "./messages/mobile/features/payments.en.json";
import paymentsFr from "./messages/mobile/features/payments.fr.json";
import accountEn from "./messages/mobile/features/account.en.json";
import accountFr from "./messages/mobile/features/account.fr.json";
import disputeEn from "./messages/mobile/features/dispute.en.json";
import disputeFr from "./messages/mobile/features/dispute.fr.json";
import welperShellEn from "./messages/mobile/features/welper-shell.en.json";
import welperShellFr from "./messages/mobile/features/welper-shell.fr.json";
import jobsEn from "./messages/mobile/features/jobs.en.json";
import jobsFr from "./messages/mobile/features/jobs.fr.json";
import availabilityEn from "./messages/mobile/features/availability.en.json";
import availabilityFr from "./messages/mobile/features/availability.fr.json";
import payoutEn from "./messages/mobile/features/payout.en.json";
import payoutFr from "./messages/mobile/features/payout.fr.json";
import chatEn from "./messages/mobile/features/chat.en.json";
import chatFr from "./messages/mobile/features/chat.fr.json";
import notificationsEn from "./messages/mobile/features/notifications.en.json";
import notificationsFr from "./messages/mobile/features/notifications.fr.json";
import linksEn from "./messages/mobile/features/links.en.json";
import linksFr from "./messages/mobile/features/links.fr.json";
import setupEn from "./messages/mobile/features/setup.en.json";
import setupFr from "./messages/mobile/features/setup.fr.json";
import onboardingEn from "./messages/mobile/features/onboarding.en.json";
import onboardingFr from "./messages/mobile/features/onboarding.fr.json";
import safetyEn from "./messages/mobile/features/safety.en.json";
import safetyFr from "./messages/mobile/features/safety.fr.json";

export { useLocale, useTranslations } from "use-intl";

export type AppLocale = "en" | "fr";

/**
 * Web copy (synced by `scripts/sync-mobile-messages.mjs`) plus the app-only
 * `mobile` namespace. Top-level namespaces don't overlap.
 */
/**
 * App-only copy for Phase 2 features lives in one file per feature
 * (`messages/mobile/features/<feature>.<locale>.json`), nested under
 * `mobile.<feature>`, so features can be edited independently.
 */
const FEATURES = {
  en: { shell: shellEn, explore: exploreEn, welper: welperEn, booking: bookingEn, bookings: bookingsEn, payments: paymentsEn, account: accountEn, dispute: disputeEn, welperShell: welperShellEn, jobs: jobsEn, availability: availabilityEn, payout: payoutEn, chat: chatEn, notifications: notificationsEn, links: linksEn, setup: setupEn, onboarding: onboardingEn, safety: safetyEn },
  fr: { shell: shellFr, explore: exploreFr, welper: welperFr, booking: bookingFr, bookings: bookingsFr, payments: paymentsFr, account: accountFr, dispute: disputeFr, welperShell: welperShellFr, jobs: jobsFr, availability: availabilityFr, payout: payoutFr, chat: chatFr, notifications: notificationsFr, links: linksFr, setup: setupFr, onboarding: onboardingFr, safety: safetyFr },
} as const;

export const MESSAGES = {
  en: { ...webEn, mobile: { ...mobileEn.mobile, ...FEATURES.en } },
  fr: { ...webFr, mobile: { ...mobileFr.mobile, ...FEATURES.fr } },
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
