"use client";

import { MobileNavigation } from "../shared/mobile-navigation";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { Link, usePathname } from "@/i18n/navigation";
import { isMarketingNavActive } from "@/i18n/path-utils";
import { useSearchDestination } from "@/lib/hooks/use-search-destination";
import { syncPublicRouteLocale } from "@/lib/i18n/sync-public-route-locale";
import { MarketingLogo } from "../shared/marketing-logo";
import {
  MARKETING_NAV_KEY_BY_HREF,
  MARKETING_PRIMARY_NAV_HREFS,
} from "../shared/marketing-nav-links";
import { LanguageSwitcher } from "../shared/language-switcher";
import { IMMERSIVE_SHELL_LOGO_PAD_PX } from "./immersive-shell";

export function HeroImmersiveFloatingNav({ headlineFontCss }: { headlineFontCss: string }) {
  const pathname = usePathname() ?? "/";
  const locale = useLocale();
  const t = useTranslations("marketing");
  const tNav = useTranslations("marketing.nav");
  const searchHref = useSearchDestination();

  return (
    <>
      <header
        data-hero-immersive-nav
        style={{
          position: "absolute",
          top: 20,
          left: "var(--immersive-shell-x)",
          zIndex: 5,
          width: "var(--immersive-shell-w)",
          padding: `10px 14px 10px ${IMMERSIVE_SHELL_LOGO_PAD_PX}px`,
          borderRadius: 9999,
          background: "rgba(255,255,255,0.92)",
          border: "1px solid rgba(0,73,47,0.1)",
          boxShadow: "0 12px 40px rgba(0,25,18,0.15)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          fontFamily: headlineFontCss,
          fontWeight: 700,
        }}
      >
        <Link href="/" style={{ textDecoration: "none", flexShrink: 0 }} aria-label={t("a11y.home")}>
          <MarketingLogo height={32} />
        </Link>

        <nav
          aria-label={t("a11y.primaryNav")}
          data-immersive-desktop-links
          style={{
            flex: 1,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            minWidth: 0,
          }}
        >
          {MARKETING_PRIMARY_NAV_HREFS.map((href) => {
            const active = isMarketingNavActive(pathname, href);
            const key = MARKETING_NAV_KEY_BY_HREF[href];
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                style={{
                  padding: "8px 12px",
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: 700,
                  color: active ? "var(--evergreen)" : "rgba(0,73,47,0.78)",
                  background: active ? "rgba(0,73,47,0.08)" : "transparent",
                  textDecoration: "none",
                  whiteSpace: "nowrap",
                }}
              >
                {tNav(key)}
              </Link>
            );
          })}
        </nav>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <div data-immersive-header-lang>
            <LanguageSwitcher />
          </div>
          <Link
            href="/login"
            data-immersive-header-cta
            className="btn btn-ghost"
            style={{
              padding: "8px 14px",
              fontSize: 13,
              borderColor: "rgba(0,73,47,0.2)",
              fontWeight: 700,
              fontFamily: headlineFontCss,
            }}
          >
            {tNav("signIn")}
          </Link>
          <NextLink
            href={searchHref}
            data-immersive-header-cta
            className="btn btn-primary"
            style={{ padding: "8px 16px", fontSize: 13, fontWeight: 700, fontFamily: headlineFontCss }}
            onClick={() => syncPublicRouteLocale(locale)}
          >
            {tNav("findHelp")}
            <span aria-hidden="true" style={{ display: "inline-block", transform: "translateY(-1px)" }}>
              →
            </span>
          </NextLink>
          <MobileNavigation searchHref={searchHref} immersive />
        </div>
      </header>
    </>
  );
}
