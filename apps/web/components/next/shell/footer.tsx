"use client";

import { useLocale, useTranslations } from "next-intl";
import { MarketingLogo } from "@/components/features/marketing/shared/marketing-logo";
import { marketingHref } from "@/lib/i18n/marketing-href";
import type { Locale } from "@/i18n/routing";

const SOCIAL_LINKS = [
  { label: "Facebook", href: "https://www.facebook.com/profile.php?id=61567276187526" },
  { label: "Instagram", href: "https://www.instagram.com/welpco_?igsh=a3dic2l1cnJqNjly" },
  { label: "LinkedIn", href: "https://www.linkedin.com/company/societewelpco" },
] as const;

/** Public-site links open in a new tab so the signed-in page stays put. */
export function NextFooter() {
  const locale = useLocale() as Locale;
  const t = useTranslations("marketing.footer");
  const tApp = useTranslations("dashboard.footer");

  const links = [
    { label: t("links.faq"), href: marketingHref(locale, "/faq") },
    { label: t("links.contactUs"), href: marketingHref(locale, "/contact") },
    { label: t("links.aboutUs"), href: marketingHref(locale, "/about") },
    { label: t("links.refundPolicy"), href: marketingHref(locale, "/legal/refund") },
    { label: t("links.cancellationPolicy"), href: marketingHref(locale, "/legal/cancellation") },
    { label: t("terms"), href: marketingHref(locale, "/legal/terms") },
    { label: t("privacy"), href: marketingHref(locale, "/legal/privacy") },
    { label: t("codeOfConduct"), href: marketingHref(locale, "/legal/code-of-conduct") },
    ...SOCIAL_LINKS,
  ];

  return (
    <footer className="nx-footer">
      <div className="nx-footer-inner">
        <MarketingLogo height={24} variant="light" className="nx-only-light" />
            <MarketingLogo height={24} variant="footer" className="nx-only-dark" />
        <nav aria-label={tApp("heading")} className="nx-footer-links">
          {links.map((link) => (
            <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
