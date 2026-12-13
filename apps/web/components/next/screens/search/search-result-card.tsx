"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Star } from "lucide-react";
import type { WeeklyAvailabilityDisplayLabels, WeeklyAvailabilitySummary } from "@welpco/ui/platform";
import { Avatar, Badge, Btn } from "@/components/next/ui";
import { WeekStrip } from "@/components/next/ui/week";
import { useSearchLabels } from "@/lib/i18n/use-dashboard-labels";
import { formatHourlyRate } from "./helpers";

export interface SearchResultCardItem {
  welperId: string;
  name: string;
  /** Main service, already localized. */
  title: string;
  /** Distance and area, already formatted. */
  location: string;
  hourlyRate: number;
  rating: number;
  reviews: number;
  /** First lines of the Welper's own description. */
  bio?: string | null;
  completedJobs?: number;
  responseTimeMinutes?: number | null;
  /** What a recent customer wrote about them. */
  reviewSnippet?: string | null;
  specialties: string[];
  imageUrl?: string;
  verified: boolean;
  isMinor: boolean;
  weeklyAvailability?: WeeklyAvailabilitySummary | null;
}

const MAX_TAGS = 4;

/** One welper in the results: who they are, what they charge, and the two actions. */
export function SearchResultCard({
  item,
  availabilityLabels,
  onView,
  onBook,
}: {
  item: SearchResultCardItem;
  availabilityLabels: WeeklyAvailabilityDisplayLabels;
  onView: (welperId: string) => void;
  onBook: (welperId: string) => void;
}) {
  const t = useTranslations("next.search");
  const labels = useSearchLabels();
  const locale = useLocale();
  // Zero reviews is not a zero-star welper: only show a rating backed by reviews.
  // A photo that fails to load falls back to initials, as the classic avatar does.
  const [brokenPhoto, setBrokenPhoto] = useState<string | null>(null);
  const photo = item.imageUrl && item.imageUrl !== brokenPhoto ? item.imageUrl : undefined;
  const price = formatHourlyRate(item.hourlyRate, locale, labels.filters.priceAmount);
  const hasRating = item.rating > 0 && item.reviews > 0;
  const minutes = item.responseTimeMinutes;
  const facts = [
    item.completedJobs && item.completedJobs > 0 ? t("jobsDone", { count: item.completedJobs }) : null,
    typeof minutes === "number"
      ? minutes < 60
        ? t("repliesMinutes", { minutes: Math.max(1, minutes) })
        : t("repliesHours", { hours: Math.max(1, Math.round(minutes / 60)) })
      : null,
  ].filter((fact): fact is string => Boolean(fact));
  const tags = [item.title, ...item.specialties.filter((s) => s !== item.title)]
    .filter((tag, index, all) => tag && all.indexOf(tag) === index)
    .slice(0, MAX_TAGS);

  return (
    <article className="nx-card nx-search-card">
      <span
        className="nx-search-card-avatar"
        onErrorCapture={() => setBrokenPhoto(item.imageUrl ?? null)}
      >
        <Avatar src={photo} name={item.name} size={76} />
      </span>
      <div className="nx-search-card-body">
        <div className="nx-row nx-gap-2">
          <h2 className="nx-h2 nx-search-card-name">{item.name}</h2>
          {item.verified ? <Badge tone="green">{labels.card.verifiedBadgePassed}</Badge> : null}
          {item.isMinor ? (
            <span title={labels.profileDialog.minorBadgeTooltip}>
              <Badge tone="amber">{labels.profileDialog.minorBadge}</Badge>
              <span className="nx-sr">{`: ${labels.profileDialog.minorBadgeTooltip}`}</span>
            </span>
          ) : null}
        </div>
        <span className="nx-muted nx-search-reputation">
          {hasRating ? (
            <>
              <span className="nx-sr">{labels.card.ratedAria(item.rating, item.reviews)}</span>
              <span aria-hidden className="nx-search-rating">
                <Star size={14} className="nx-search-star" fill="currentColor" style={{ verticalAlign: "-2px" }} />{" "}
                {new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
                  item.rating,
                )}
                {" · "}
                {t("reviews", { count: item.reviews })}
              </span>
            </>
          ) : (
            labels.card.noReviewsYet
          )}
          {item.location ? <span>{item.location}</span> : null}
        </span>
        {facts.length > 0 ? (
          <span className="nx-search-facts">
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </span>
        ) : null}
        {/* A customer's words persuade more than the Welper's own. */}
        {item.reviewSnippet ? (
          <blockquote className="nx-search-quote">
            <span className="nx-sr">{t("customerSaid")} </span>“{item.reviewSnippet}”
          </blockquote>
        ) : item.bio ? (
          <p className="nx-search-bio">{item.bio}</p>
        ) : null}
        {tags.length > 0 ? (
          <div className="nx-row nx-gap-2">
            {tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        ) : null}
        {item.weeklyAvailability ? (
          <WeekStrip availability={item.weeklyAvailability} labels={availabilityLabels} locale={locale} showLabel={false} />
        ) : null}
      </div>
      <div className="nx-search-card-side">
        <div className="nx-search-price-tag">
          <span className="nx-search-price-amount">{price}</span>
          <span className="nx-muted">{t("perHour")}</span>
        </div>
        <div className="nx-row nx-gap-2">
          <Btn
            variant="secondary"
            onClick={() => onView(item.welperId)}
            aria-label={t("viewProfileOf", { name: item.name })}
          >
            {labels.card.viewProfile}
          </Btn>
          <Btn onClick={() => onBook(item.welperId)} aria-label={t("bookWith", { name: item.name })}>
            {labels.card.book}
          </Btn>
        </div>
      </div>
    </article>
  );
}
