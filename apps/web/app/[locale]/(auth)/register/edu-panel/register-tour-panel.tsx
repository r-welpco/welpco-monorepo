"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  BadgeCheck,
  Briefcase,
  Calendar,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  MapPin,
  MessageCircle,
  Receipt,
  Search,
  Star,
  Tag,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { WelpcoLogo } from "@welpco/ui/platform/layout";
import type { SelectedRole } from "@welpco/types";
import type { Locale } from "@/i18n/routing";
import { localizedPath } from "@/i18n/locale-routes";
import type { AuthTour, AuthTourArt } from "@/lib/auth/auth-ui";
import { useEduCarousel } from "./use-edu-carousel";
import styles from "./register-tour-panel.module.css";

const LINE_ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  calendar: Calendar,
  "calendar-check": CalendarCheck,
  chat: MessageCircle,
  check: Check,
  clock: Clock,
  "map-pin": MapPin,
  receipt: Receipt,
  tag: Tag,
  wallet: Wallet,
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .replace(/[^\p{L}]/gu, "")
    .slice(0, 2)
    .toUpperCase();
}

function Portrait({ name, small }: { name: string; small?: boolean }) {
  return (
    <span className={small ? `${styles.portrait} ${styles.portraitSmall}` : styles.portrait}>
      {initials(name)}
    </span>
  );
}

/** Sample product card for a slide. Decorative: the slide text carries the meaning. */
function TourArt({ art }: { art: AuthTourArt }) {
  if (art.kind === "search") {
    return (
      <div className={styles.card}>
        <div className={styles.searchField}>
          <Search size={16} strokeWidth={2} />
          <span>{art.query}</span>
        </div>
        {art.results.map((result) => (
          <div key={result.name} className={styles.row}>
            <Portrait name={result.name} small />
            <div className={styles.rowText}>
              <span className={styles.name}>{result.name}</span>
              <span className={styles.meta}>{result.meta}</span>
            </div>
            <span className={styles.rating}>
              <Star size={14} strokeWidth={0} fill="currentColor" className={styles.star} />
              {result.rating}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (art.kind === "profile") {
    return (
      <div className={styles.card}>
        <div className={styles.row}>
          <Portrait name={art.name} />
          <div className={styles.rowText}>
            <span className={styles.name}>{art.name}</span>
            <span className={styles.meta}>{art.service}</span>
          </div>
          <span className={styles.badge}>
            <BadgeCheck size={14} strokeWidth={2} />
            {art.badge}
          </span>
        </div>
        <span className={styles.rating}>
          <Star size={15} strokeWidth={0} fill="currentColor" className={styles.star} />
          {art.rating}
        </span>
        <hr className={styles.rule} />
        <p className={styles.quote}>{art.quote}</p>
      </div>
    );
  }

  return (
    <div className={styles.card}>
      {art.lines.map((line) => {
        const Icon = LINE_ICONS[line.icon] ?? Check;
        return (
          <div key={line.text} className={styles.line}>
            <span className={styles.lineIcon}>
              <Icon size={16} strokeWidth={2} />
            </span>
            <span>{line.text}</span>
          </div>
        );
      })}
      <hr className={styles.rule} />
      <span className={styles.badge}>
        <CircleCheck size={14} strokeWidth={2} />
        {art.badge}
      </span>
    </div>
  );
}

/**
 * Sign-up side panel of the redesign: a short tour with sample product cards,
 * one set of slides per role. Same carousel behaviour and labels as the
 * classic panel.
 */
export function RegisterTourPanel({
  role,
  tour,
}: {
  role: SelectedRole | null;
  tour: AuthTour;
}) {
  const t = useTranslations("auth.register.eduPanel");
  const locale = useLocale() as Locale;
  const setKey = role ?? "generic";
  const slides = tour.sets[setKey] ?? tour.sets.generic;
  const carousel = useEduCarousel(slides.length, false, setKey);
  const { index, paused } = carousel;

  return (
    <aside className={styles.panel} aria-label={t("ariaLabel")}>
      <Link href={localizedPath("/", locale)} className={styles.logoLink} aria-label="Welpco">
        <WelpcoLogo variant="cream" height={32} decorative />
      </Link>

      <div
        role="group"
        aria-roledescription="carousel"
        aria-label={t("ariaLabel")}
        className={styles.carousel}
        onMouseEnter={() => carousel.setHovered(true)}
        onMouseLeave={() => carousel.setHovered(false)}
        onFocus={() => carousel.setFocusWithin(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            carousel.setFocusWithin(false);
          }
        }}
      >
        <div className={styles.slides} aria-live={paused ? "polite" : "off"}>
          {slides.map((slide, i) => {
            const isActive = i === index;
            return (
              <div
                key={`${setKey}-${i}`}
                className={isActive ? `${styles.slide} ${styles.slideActive}` : styles.slide}
                role="group"
                aria-roledescription="slide"
                aria-label={t("slideOf", { current: i + 1, total: slides.length })}
                aria-hidden={isActive ? undefined : true}
              >
                {setKey === "generic" && i === 0 ? (
                  <div className={`${styles.art} nx-auth-neighbourhood`} aria-hidden="true" />
                ) : (
                  <div className={styles.art} aria-hidden="true">
                    <TourArt art={slide.art} />
                  </div>
                )}
                <h2 className={styles.title}>{slide.title}</h2>
                <p className={styles.body}>{slide.body}</p>
              </div>
            );
          })}
        </div>

        <div className={styles.controls}>
          <div className={styles.dots}>
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                className={i === index ? `${styles.dot} ${styles.dotActive}` : styles.dot}
                aria-label={t("goToSlide", { index: i + 1 })}
                aria-current={i === index ? "true" : undefined}
                onClick={() => carousel.goTo(i)}
              />
            ))}
          </div>
          <div className={styles.nav}>
            <button type="button" className={styles.navButton} aria-label={t("prev")} onClick={carousel.prev}>
              <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
            </button>
            <button type="button" className={styles.navButton} aria-label={t("next")} onClick={carousel.next}>
              <ChevronRight size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
