"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";
import NextLink from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { isMarketingNavActive } from "@/i18n/path-utils";
import { syncPublicRouteLocale } from "@/lib/i18n/sync-public-route-locale";
import { MARKETING_NAV_KEY_BY_HREF, MARKETING_PRIMARY_NAV_HREFS } from "./marketing-nav-links";
import { LanguageSwitcher } from "./language-switcher";

/** Portal outside the sticky headers, inside the marketing theme. */
export function MobileNavigation({
  searchHref,
  immersive = false,
}: {
  searchHref: string;
  immersive?: boolean;
}) {
  const t = useTranslations("marketing");
  const locale = useLocale();
  const path = usePathname() ?? "/";
  const [container, setContainer] = useState<HTMLElement | null>(null);
  return (
    <Dialog.Root>
      <Dialog.Trigger
        className="marketing-menu-button"
        data-immersive-burger={immersive || undefined}
        data-topnav-burger={!immersive || undefined}
        aria-label={t("a11y.openMenu")}
        onClick={(event) => setContainer(event.currentTarget.closest<HTMLElement>(".welpco"))}
      >
        <Menu size={20} aria-hidden />
      </Dialog.Trigger>
      <Dialog.Portal container={container}>
        <Dialog.Overlay data-mobile-drawer />
        <Dialog.Content data-mobile-panel aria-describedby={undefined}>
          <div className="marketing-menu-head">
            <Dialog.Title>{t("a11y.mobileNav")}</Dialog.Title>
            <Dialog.Close className="marketing-menu-button" aria-label={t("a11y.closeMenu")}>
              <X size={20} aria-hidden />
            </Dialog.Close>
          </div>
          <nav aria-label={t("a11y.mobileNav")}>
            {MARKETING_PRIMARY_NAV_HREFS.map((href) => (
              <Dialog.Close asChild key={href}>
                <Link href={href} aria-current={isMarketingNavActive(path, href) ? "page" : undefined}>
                  {t(`nav.${MARKETING_NAV_KEY_BY_HREF[href]}`)}
                </Link>
              </Dialog.Close>
            ))}
          </nav>
          <div data-mobile-lang>
            <LanguageSwitcher />
          </div>
          <div data-mobile-cta-row>
            <Dialog.Close asChild>
              <Link href="/login" className="btn btn-ghost">
                {t("nav.signIn")}
              </Link>
            </Dialog.Close>
            <Dialog.Close asChild>
              <NextLink
                href={searchHref}
                className="btn btn-primary"
                onClick={() => syncPublicRouteLocale(locale)}
              >
                {t("nav.findHelp")}
              </NextLink>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
