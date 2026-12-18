"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import { isAuthRoute } from "@/i18n/locale-routes";
import { usePathname, useRouter } from "@/i18n/navigation";
import { localeFromUseLocale } from "@/lib/i18n/app-locale";
import { updatePreferredLocale } from "@/lib/services/user-service";

const LOCALES = ["en", "fr"] as const;

const LOCALE_COOKIE = "NEXT_LOCALE";
const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Persist explicit user choice — geo defaults do not set this cookie. */
function persistLocaleCookie(locale: (typeof LOCALES)[number]) {
  document.cookie = `${LOCALE_COOKIE}=${locale};path=/;max-age=${LOCALE_COOKIE_MAX_AGE};SameSite=Lax`;
}

export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("marketing.languageSwitcher");

  const handleLocaleChange = (code: (typeof LOCALES)[number]) => {
    if (code === locale) return;
    persistLocaleCookie(code);
    // Auth URLs carry the booking destination or a one-time recovery link.
    const href = isAuthRoute(pathname) ? pathname + window.location.search : pathname;
    router.replace(href, { locale: code });
    if (status === "authenticated") {
      void updatePreferredLocale(localeFromUseLocale(code)).catch(() => {
        // Non-blocking — UI locale still updates via router
      });
    }
  };

  return (
    <div
      className={className}
      role="group"
      aria-label="Language"
      style={{
        display: "inline-flex",
        gap: 4,
        alignItems: "center",
        padding: 3,
        borderRadius: 999,
        border: "1px solid var(--line)",
        background: "var(--pill-bg)",
      }}
    >
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => handleLocaleChange(code)}
          aria-label={code === "en" ? t("english") : t("french")}
          aria-pressed={locale === code}
          style={{
            padding: "6px 10px",
            borderRadius: 999,
            border: "none",
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            fontWeight: locale === code ? 600 : 400,
            letterSpacing: "0.06em",
            cursor: "pointer",
            background: locale === code ? "var(--fg)" : "transparent",
            color: locale === code ? "var(--bg)" : "var(--fg-muted)",
            transition: "background 160ms ease, color 160ms ease",
          }}
        >
          {code === "en" ? t("en") : t("fr")}
        </button>
      ))}
    </div>
  );
}
