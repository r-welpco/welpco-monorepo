"use client";

import { ArrowRight, ShieldCheck, CreditCard } from "lucide-react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { HeroVideoMedia } from "./hero-video-media";
import { HeroImmersiveFloatingNav } from "./hero-immersive-floating-nav";
import {
  IMMERSIVE_HEADLINE_FONT_CSS,
  immersiveHeadlineItalicFont,
} from "./immersive-hero-fonts";
import {
  IMMERSIVE_SHELL_INLINE,
  IMMERSIVE_SHELL_LOGO_PAD_PX,
  IMMERSIVE_SHELL_WIDTH,
} from "./immersive-shell";
import { syncPublicRouteLocale } from "@/lib/i18n/sync-public-route-locale";
import { useSearchDestination } from "@/lib/hooks/use-search-destination";
import { Link as LocaleLink } from "@/i18n/navigation";

const HERO_TYPO = {
  headlineFont: "body" as const,
  headlineWeight: 550,
  subheadWeight: 420,
};

export function HeroImmersive() {
  const t = useTranslations("marketing.home.hero");
  const locale = useLocale();
  const searchHref = useSearchDestination();
  const headlineFamily = IMMERSIVE_HEADLINE_FONT_CSS[HERO_TYPO.headlineFont];
  const accentLineFont = immersiveHeadlineItalicFont("display");

  const immersiveShellVars = {
    "--immersive-shell-w": IMMERSIVE_SHELL_WIDTH,
    "--immersive-shell-x": IMMERSIVE_SHELL_INLINE,
    "--immersive-shell-logo-pad": `${IMMERSIVE_SHELL_LOGO_PAD_PX}px`,
  } as CSSProperties;

  return (
    <section
      data-hero="immersive"
      style={{
        ...immersiveShellVars,
        position: "relative",
        width: "100%",
        minHeight: "clamp(590px, 78svh, 820px)",
        isolation: "isolate",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "112px 24px 56px 0",
      }}
    >
      <HeroImmersiveFloatingNav headlineFontCss={headlineFamily} />

      <div
        className="marketing-hero-media"
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
          overflow: "hidden",
          background: "var(--evergreen)",
          pointerEvents: "none",
        }}
      >
        <HeroVideoMedia />
      </div>

      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 1,
          pointerEvents: "none",
          background: "var(--hero-shade)",
        }}
      />

      <div
        style={{
          position: "relative",
          zIndex: 2,
          width: "calc(100% - var(--immersive-shell-x) - var(--immersive-shell-logo-pad))",
          maxWidth: 820,
          marginLeft: "calc(var(--immersive-shell-x) + var(--immersive-shell-logo-pad))",
          textAlign: "left",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: "clamp(16px, 2.5vw, 26px)",
        }}
      >
        <h1
          style={{
            color: "var(--cream)",
            fontFamily: headlineFamily,
            fontSize: "clamp(35px, 5.6vw, 76px)",
            lineHeight: 1.04,
            margin: 0,
            fontWeight: HERO_TYPO.headlineWeight,
          }}
        >
          {t("line1")}
          <br />
          <span
            style={{
              color: "var(--accent-soft)",
              fontFamily: accentLineFont,
              fontStyle: "italic",
            }}
          >
            {t("line2")}
          </span>
        </h1>
        <p
          style={{
            margin: 0,
            fontFamily: "var(--font-body)",
            fontSize: "clamp(16px, 2vw, 19px)",
            lineHeight: 1.55,
            color: "var(--cream)",
            maxWidth: 510,
            fontWeight: HERO_TYPO.subheadWeight,
          }}
        >
          {t("subhead")}
        </p>
        <div className="marketing-hero-actions">
          <Link
            href={searchHref}
            className="btn btn-accent marketing-find"
            style={{ justifyContent: "center", padding: "14px 22px" }}
            onClick={() => syncPublicRouteLocale(locale)}
          >
            {t("findHelp")} <ArrowRight size={20} aria-hidden />
          </Link>
          <LocaleLink
            href="/register"
            className="btn"
            style={{
              justifyContent: "center",
              padding: "14px 22px",
              background: "rgba(0,32,21,.28)",
              color: "white",
              border: "1px solid rgba(255,255,255,.72)",
              fontWeight: 600,
            }}
          >
            {t("becomeWelper")}
          </LocaleLink>
        </div>
        <div className="marketing-hero-trust">
          <span><ShieldCheck size={18} aria-hidden />{t("badgeHint")}</span>
          <span><CreditCard size={18} aria-hidden />{t("paymentHint")}</span>
        </div>
      </div>
    </section>
  );
}
