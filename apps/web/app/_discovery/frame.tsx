"use client";

import { createContext, useContext, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import { NextShell } from "@/components/next/shell/shell";
import { CustomerHeader } from "@welpco/ui/platform/layout";
import { MarketingLogo } from "@/components/features/marketing/shared/marketing-logo";
import { PublicSiteFooter } from "@/components/layout/public-site-footer";
import { NextBodyFont } from "@/components/next/body-font";
import { LinkBtn } from "@/components/next/ui";
import type { UiVersion } from "@/lib/ui-version";
import "@/components/next/next.css";
import "./discovery.css";

const Version = createContext<UiVersion>("classic");

export function DiscoveryVersion({ version, children }: { version: UiVersion; children: ReactNode }) {
  return <Version.Provider value={version}>{children}</Version.Provider>;
}

export function useNextDiscovery() {
  return useContext(Version) === "next";
}

export function DiscoveryFrame({
  signedIn,
  returnTo,
  children,
}: {
  signedIn: boolean;
  returnTo: string;
  children: ReactNode;
}) {
  const t = useTranslations("publicSearch");
  const shell = useTranslations("next.shell");
  const { data: session } = useSession();
  const user = session?.user;
  if (user?.role === "customer" && user.id && user.email) {
    return (
      <NextShell user={{ ...user, id: user.id, role: user.role, email: user.email, emailVerified: !!user.emailVerified }}>
        {children}
      </NextShell>
    );
  }
  const next = encodeURIComponent(returnTo);
  return (
    <div className="nx-root nx-discovery" data-ui="next">
      <NextBodyFont />
      <a className="nx-skip" href="#discovery-main">
        {shell("skipToContent")}
      </a>
      {signedIn ? (
        <CustomerHeader signedIn signedOutReturnTo={returnTo} />
      ) : (
        <header className="nx-header">
          <div className="nx-header-inner nx-between">
            <Link href="/" className="nx-logo" aria-label={shell("homeAria")}>
              <MarketingLogo height={28} variant="light" className="nx-only-light" />
              <MarketingLogo height={28} variant="footer" className="nx-only-dark" />
            </Link>
            <div className="nx-row nx-gap-2">
              <LinkBtn href={`/login?next=${next}`} variant="secondary">
                {t("signIn")}
              </LinkBtn>
              <LinkBtn href={`/register?next=${next}`}>{t("signUp")}</LinkBtn>
            </div>
          </div>
        </header>
      )}
      <main id="discovery-main" tabIndex={-1}>
        {children}
      </main>
      <PublicSiteFooter />
    </div>
  );
}
