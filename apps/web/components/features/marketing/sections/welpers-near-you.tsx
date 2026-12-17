"use client";

import { serviceLocality } from "@welpco/domain";
import { rememberProfileOrigin, useRestoreProfileCard } from "@/lib/search/profile-return";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRememberArea, useSearchArea } from "@/lib/hooks/use-search-area";
import { jobFromSearch, normalizePostalCode } from "@/lib/search/area";
import { useSearchServices } from "@/lib/hooks/use-service-discovery";
import { useSearchDestination } from "@/lib/hooks/use-search-destination";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { syncPublicRouteLocale } from "@/lib/i18n/sync-public-route-locale";
import { localizedPath } from "@/i18n/locale-routes";
import type { Locale } from "@/i18n/routing";
import { withNext } from "@/lib/auth/safe-next";
import { maskCustomerWelperName } from "@/lib/display-name";
import type { SearchResultItem } from "@/types";
import { SectionHeader } from "./section-header";
import styles from "./welpers-near-you.module.css";

const DEFAULT_POSTAL = (process.env.NEXT_PUBLIC_DEFAULT_SEARCH_POSTAL ?? "").trim() || "H2X 1Y4";
/** Postal disambiguation only (matches `/search`'s convention). */
const DEFAULT_COUNTRY_CODE =
  (process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE ?? "").trim() || "CA";
const LIMIT = 8;
const CARD_WIDTH = 300;
const CARD_GAP = 18;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function formatRate(rate: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: Number.isInteger(rate) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rate);
}

export function WelpersNearYou() {
  const t = useTranslations("marketing.home.nearYou");
  const locale = useLocale();

  const [activePostal, setActivePostal] = useState<string | null>(null);
  const remembered = useSearchArea("guest");
  const [draft, setPostalInput] = useState<string | null>(null);
  const postalInput = draft ?? remembered ?? "";
  const [invalid, setInvalid] = useState(false);

  const postalCode = activePostal ?? remembered ?? DEFAULT_POSTAL;

  const params = useMemo(
    () => ({
      postalCode,
      countryCode: DEFAULT_COUNTRY_CODE,
      page: 1,
      limit: LIMIT,
      sort: "relevance" as const,
    }),
    [postalCode],
  );

  const { data, isFetching, isError, isPlaceholderData, refetch } = useSearchServices(params);
  const items: SearchResultItem[] = isPlaceholderData ? [] : data?.items ?? [];
  useRememberArea("guest", data && !isPlaceholderData && !isError ? activePostal : null);

  // --- Rail scrolling (desktop arrows) ---
  const railRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateArrows = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);

  const scrollRailToStart = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    el.scrollLeft = 0;
    updateArrows();
  }, [updateArrows]);

  useLayoutEffect(() => {
    scrollRailToStart();
  }, [scrollRailToStart, items.length, postalCode]);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    updateArrows();
    el.addEventListener("scroll", updateArrows, { passive: true });
    window.addEventListener("resize", updateArrows);
    return () => {
      el.removeEventListener("scroll", updateArrows);
      window.removeEventListener("resize", updateArrows);
    };
  }, [updateArrows, items.length]);

  const scrollByCards = useCallback((direction: 1 | -1) => {
    railRef.current?.scrollBy({
      left: direction * (CARD_WIDTH + CARD_GAP) * 2,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  const handlePostalSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const postal = normalizePostalCode(postalInput);
      setInvalid(!postal);
      if (!postal) return;
      setPostalInput(postal);
      setActivePostal(postal);
    },
    [postalInput],
  );

  const searchHref = useSearchDestination(
    `/search?postalCode=${encodeURIComponent(postalCode)}`,
  );
  const postJobHref = withNext(
    localizedPath("/register", locale as Locale),
    jobFromSearch(undefined, activePostal ?? remembered ?? undefined),
  );
  const suggested = !activePostal && !remembered;
  const showRail = items.length > 3;
  const cards = items.map((item) => (
    <WelperRailCard key={item.welperId} item={item} locale={locale} />
  ));

  return (
    <section className={`section ${styles.section}`} id="near-you">
      <div className="container">
        <SectionHeader
          eyebrow={t(suggested ? "suggested" : "eyebrow")}
          title={
            <>
              {t("titleLine1")}{" "}
              <span className="display-italic">{t(suggested ? "sampleTitle" : "titleLine2")}</span>
            </>
          }
          subtitle={t(suggested ? "sampleArea" : "area", { postal: postalCode })}
          cta={
            <div className={styles.tools}>
              <form className={styles.postalForm} onSubmit={handlePostalSubmit}>
                <label className={styles.postalLabel} htmlFor="near-you-postal">
                  {t("postalLabel")}
                </label>
                <div className={styles.postalRow}>
                  <input
                    id="near-you-postal"
                    className={styles.postalInput}
                    type="text"
                    value={postalInput}
                    onChange={(e) => {
                      setPostalInput(e.target.value);
                      setInvalid(false);
                    }}
                    aria-invalid={invalid}
                    aria-describedby={invalid ? "near-you-error" : undefined}
                    placeholder={t("postalPlaceholder")}
                    autoComplete="postal-code"
                    inputMode="text"
                    enterKeyHint="search"
                    maxLength={10}
                  />
                  <button type="submit" className="btn btn-ghost">
                    {t("postalSubmit")}
                  </button>
                </div>
                {invalid && <span id="near-you-error" role="alert">{t("invalid")}</span>}
              </form>
              {items.length > 0 && (
                <Link href={searchHref} className={styles.seeAll} onClick={() => syncPublicRouteLocale(locale)}>
                  {t("seeAll")} <ArrowRight aria-hidden size={18} />
                </Link>
              )}
            </div>
          }
        />

        {isError ? (
          <div className={styles.emptyNote} role="alert">
            {t("failed")} <button type="button" className="btn btn-ghost" onClick={() => void refetch()}>{t("retry")}</button>
          </div>
        ) : !items.length ? (
          <p className={styles.emptyNote} role="status">{t(isFetching ? "loading" : "emptyForPostal")}</p>
        ) : !showRail ? (
          <div className={styles.grid} aria-label={t("railLabel")} role="region">{cards}</div>
        ) : (
          <div className={styles.railWrap}>
            <button
              type="button"
              className={`${styles.arrow} ${styles.arrowPrev}`}
              onClick={() => scrollByCards(-1)}
              disabled={!canPrev}
              aria-label={t("prevAria")}
            >
              <ChevronLeft aria-hidden width={20} height={20} strokeWidth={1.75} />
            </button>

            <div
              ref={railRef}
              className={styles.rail}
              role="region"
              aria-label={t("railLabel")}
              aria-busy={isFetching}
              tabIndex={0}
            >
              {cards}
            </div>

            <button
              type="button"
              className={`${styles.arrow} ${styles.arrowNext}`}
              onClick={() => scrollByCards(1)}
              disabled={!canNext}
              aria-label={t("nextAria")}
            >
              <ChevronRight aria-hidden width={20} height={20} strokeWidth={1.75} />
            </button>
          </div>
        )}

        <aside className={styles.marketplaceCta} aria-labelledby="near-you-marketplace-title">
          <div className={styles.marketplaceCtaCopy}>
            <h3 id="near-you-marketplace-title">{t("marketplaceTitle")}</h3>
            <p>{t("marketplaceDescription")}</p>
          </div>
          <Link href={postJobHref} className="btn btn-primary">
            {t("postJob")}
            <ArrowRight aria-hidden width={18} height={18} strokeWidth={1.75} />
          </Link>
        </aside>
      </div>
    </section>
  );
}

function WelperRailCard({
  item,
  locale,
}: {
  item: SearchResultItem;
  locale: string;
}) {
  const t = useTranslations("marketing.home.nearYou");
  const categoryDisplayName = useCategoryDisplayName();
  const name = maskCustomerWelperName(item.name);
  useRestoreProfileCard(item.welperId);
  const area = serviceLocality(item);
  const rawCategory = item.categories?.[0] ?? item.title;
  const category = categoryDisplayName(rawCategory);
  const hasRating =
    typeof item.rating === "number" &&
    typeof item.reviewCount === "number" &&
    item.reviewCount > 0;

  return (
    <Link
      href={`/welper/${encodeURIComponent(item.welperId)}?from=landing`}
      id={"provider-" + item.welperId}
      onNavigate={() => rememberProfileOrigin(item.welperId)}
      className={styles.card}
      onClick={() => syncPublicRouteLocale(locale)}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {item.profilePhotoUrl ? (
          // Remote BFF-hosted profile photo — plain <img> like the platform cards.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.profilePhotoUrl}
            alt=""
            width={72}
            height={72}
            loading="lazy"
            style={{
              width: 72,
              height: 72,
              borderRadius: 22,
              objectFit: "cover",
              flexShrink: 0,
              background: "var(--bg-soft)",
            }}
          />
        ) : (
          <div
            aria-hidden
            style={{
              width: 72,
              height: 72,
              borderRadius: 22,
              flexShrink: 0,
              background: "var(--spring-soft)",
              color: "var(--evergreen)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "var(--font-display)",
              fontSize: 26,
            }}
          >
            {name.charAt(0).toUpperCase()}
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              lineHeight: 1.1,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {name}
          </h3>
          <div
            style={{
              fontSize: 13,
              color: "var(--fg-muted)",
              marginTop: 4,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {category}
          </div>
          {area && <div className={styles.locality}>{area}</div>}
        </div>
      </div>

      {item.bioSnippet?.trim() ? (
        <p className={styles.bioPreview}>{item.bioSnippet.trim()}</p>
      ) : null}

      {hasRating ? (
        <div
          style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13 }}
          role="group"
          aria-label={t("ratingAria", {
            rating: (item.rating as number).toLocaleString(locale, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
            count: item.reviewCount as number,
          })}
        >
          <svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M6 1l1.5 3 3.5.5-2.5 2.4.6 3.4L6 8.6 2.9 10.3l.6-3.4L1 4.5 4.5 4z"
              fill="var(--accent)"
              stroke="var(--evergreen)"
              strokeWidth="0.6"
            />
          </svg>
          <span style={{ fontWeight: 600 }} aria-hidden>
            {(item.rating as number).toLocaleString(locale, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })}
          </span>
          <span style={{ color: "var(--fg-muted)" }} aria-hidden>
            {t("reviewCount", { count: item.reviewCount as number })}
          </span>
        </div>
      ) : <span className={styles.bioPreview}>{t("noReviews")}</span>}

      <div
        style={{
          marginTop: "auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 13,
            color: "var(--evergreen)",
            letterSpacing: "0.02em",
          }}
        >
          {t("fromRate", { rate: formatRate(item.hourlyRate, locale) })}
        </span>
        {item.verified === true ? (
          <span
            className={styles.verifiedIcon}
            title={t("verified")}
            aria-label={t("verified")}
          >
            <ShieldCheck aria-hidden width={16} height={16} strokeWidth={2.25} />{t("verified")}
          </span>
        ) : null}
        <span className={styles.profileAction}>{t("viewProfile")} <ArrowRight aria-hidden size={17} /></span>
      </div>
    </Link>
  );
}
