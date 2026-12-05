"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Star } from "lucide-react";
import {
  WeeklyAvailabilityStrip,
  type WeeklyAvailabilityDisplayLabels,
  type WeeklyAvailabilitySummary,
} from "@welpco/ui/platform";
import { Avatar, Badge, Btn } from "@/components/next/ui";
import { useSearchLabels } from "@/lib/i18n/use-dashboard-labels";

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
  // Whole rates read "$32"; rates with cents keep both decimals.
  const price = Number.isInteger(item.hourlyRate)
    ? labels.filters.priceAmount(item.hourlyRate)
    : new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "CAD",
        currencyDisplay: "narrowSymbol",
      }).format(item.hourlyRate);
  const hasRating = item.rating > 0 && item.reviews > 0;
  const tags = [item.title, ...item.specialties.filter((s) => s !== item.title)]
    .filter((tag, index, all) => tag && all.indexOf(tag) === index)
    .slice(0, MAX_TAGS);

  return (
    <article className="nx-card nx-search-card">
      <span
        className="nx-search-card-avatar"
        onErrorCapture={() => setBrokenPhoto(item.imageUrl ?? null)}
      >
        <Avatar src={photo} name={item.name} size={64} />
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
        <span className="nx-muted">
          {hasRating ? (
            <>
              <span className="nx-sr">{labels.card.ratedAria(item.rating, item.reviews)}</span>
              <span aria-hidden>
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
          {item.location ? ` · ${item.location}` : null}
        </span>
        {tags.length > 0 ? (
          <div className="nx-row nx-gap-2">
            {tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        ) : null}
        {item.weeklyAvailability ? (
          <WeeklyAvailabilityStrip
            availability={item.weeklyAvailability}
            labels={availabilityLabels}
            locale={locale}
          />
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
