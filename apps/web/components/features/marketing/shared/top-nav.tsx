"use client";

import { MobileNavigation } from "./mobile-navigation";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { Link, usePathname } from "@/i18n/navigation";
import { isMarketingNavActive } from "@/i18n/path-utils";
import { useSearchDestination } from "@/lib/hooks/use-search-destination";
import { syncPublicRouteLocale } from "@/lib/i18n/sync-public-route-locale";
import { MarketingLogo } from "./marketing-logo";
import {
  MARKETING_NAV_KEY_BY_HREF,
  MARKETING_PRIMARY_NAV_HREFS,
} from "./marketing-nav-links";
import { LanguageSwitcher } from "./language-switcher";

export function TopNav() {
  const pathname = usePathname() ?? "/";
  const locale = useLocale();
  const t = useTranslations("marketing");
  const tNav = useTranslations("marketing.nav");
  const searchHref = useSearchDestination();

  return (
    <header
      data-marketing-top-nav
      style={{
        position: "sticky",
        top: 0,
        zIndex: 30,
        background: "color-mix(in oklab, var(--bg) 88%, transparent)",
        backdropFilter: "blur(10px)",
        borderBottom: "1px solid var(--line)",
      }}
    >
      <div
        className="container"
        style={{
          height: 76,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <Link href="/" style={{ textDecoration: "none" }} aria-label={t("a11y.home")}>
          <MarketingLogo height={46} />
        </Link>

        <nav
          aria-label={t("a11y.primaryNav")}
          data-topnav-links
          style={{ display: "flex", gap: 6, alignItems: "center" }}
        >
          {MARKETING_PRIMARY_NAV_HREFS.map((href) => {
            const active = isMarketingNavActive(pathname, href);
            const key = MARKETING_NAV_KEY_BY_HREF[href];
            return (
              <Link
                key={href}
                href={href}
                data-topnav-link
                aria-current={active ? "page" : undefined}
                style={{
                  padding: "10px 16px",
                  borderRadius: 999,
                  fontSize: 14,
                  fontWeight: 500,
                  color: active ? "var(--fg)" : "var(--fg-muted)",
                  background: active ? "var(--pill-bg)" : "transparent",
                  textDecoration: "none",
                  transition: "all 120ms ease",
                }}
              >
                {tNav(key)}
              </Link>
            );
          })}
        </nav>

        <div
          style={{ display: "flex", gap: 10, alignItems: "center" }}
        >
          <div data-topnav-lang-desktop>
            <LanguageSwitcher />
          </div>
          <Link
            href="/login"
            data-topnav-cta-secondary
            className="btn btn-ghost"
            style={{ padding: "10px 18px", fontSize: 14 }}
          >
            {tNav("signIn")}
          </Link>
          <NextLink
            href={searchHref}
            className="btn btn-primary"
            style={{ padding: "10px 18px", fontSize: 14 }}
            onClick={() => syncPublicRouteLocale(locale)}
          >
            {tNav("findHelp")}
            <span aria-hidden="true" style={{ display: "inline-block", transform: "translateY(-1px)" }}>
              →
            </span>
          </NextLink>
          <MobileNavigation searchHref={searchHref} />
        </div>
      </div>
    </header>
  );
}
