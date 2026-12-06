"use client";

import { useMemo } from "react";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/features/marketing/shared/language-switcher";
import { MarketingLogo } from "@/components/features/marketing/shared/marketing-logo";
import { AuthUiProvider, type AuthTips } from "@/lib/auth/auth-ui";
import { NextBodyFont } from "../body-font";
import "../next.css";
import "./auth.css";

/** Frame of the redesigned sign-in area: logo, language switch, one centred column. */
export function NextAuthShell({
  children,
  tips,
}: {
  children: React.ReactNode;
  tips: AuthTips;
}) {
  const value = useMemo(() => ({ version: "next" as const, tips }), [tips]);

  return (
    <AuthUiProvider value={value}>
      <div className="nx-root nx-auth" data-ui="next">
        <NextBodyFont />
        <header className="nx-auth-top">
          <Link href="/" className="nx-logo" aria-label="Welpco">
            <MarketingLogo height={28} variant="light" className="nx-only-light" />
            <MarketingLogo height={28} variant="footer" className="nx-only-dark" />
          </Link>
          <LanguageSwitcher />
        </header>
        <main className="nx-auth-main">{children}</main>
      </div>
    </AuthUiProvider>
  );
}
