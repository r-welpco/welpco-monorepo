"use client";

import { useState, type KeyboardEvent } from "react";
import Image from "next/image";
import { rememberProfileOrigin } from "@/lib/search/profile-return";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { format } from "date-fns";
import { ArrowRight, BriefcaseBusiness, ChevronLeft, ChevronRight, Clock, ShieldCheck, Star } from "lucide-react";
import type {
  WeeklyAvailabilityDisplayLabels,
  WelperProfileDialogLabels,
  WelperProfileDialogOffering,
  WelperProfileDialogProfile,
} from "@welpco/ui/platform";

import { Avatar, Badge, Btn, Callout, Skeleton } from "@/components/next/ui";
import { UserSafetyMenu } from "@/components/next/safety/user-safety-menu";
import { Dialog } from "@/components/next/ui/dialog";
import { Stars } from "@/components/next/ui/stars";
import { WeekStrip } from "@/components/next/ui/week";
import { useWelperReviews } from "@/lib/hooks/use-booking-review";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useSearchLabels } from "@/lib/i18n/use-dashboard-labels";
import type { PublicPortfolioPhoto } from "@/types";
import { formatHourlyRate, welperShortName } from "./helpers";

const MAX_REVIEWS = 5;
const MAX_PHOTOS = 6;

type DisplayablePhoto = PublicPortfolioPhoto & { url: string };

/**
 * Who a Welper is before booking: trust signals in the heading, then the
 * week, the services (each bookable), recent reviews and work photos.
 */
export function WelperPreviewDialog({
  welperId,
  serviceScope,
  photos,
  area,
  open,
  onOpenChange,
  profile,
  loading = false,
  onBook,
  availabilityLabels,
  availabilityLocale,
  labels,
}: {
  /** Welper whose reviews are listed; null while the dialog is closed. */
  welperId: string | null;
  serviceScope?: string;
  /** Public (approved) portfolio photos from the public profile payload. */
  photos?: PublicPortfolioPhoto[] | null;
  area?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: WelperProfileDialogProfile | null;
  loading?: boolean;
  /** Book with no offering picked yet, or with the one the visitor chose. */
  onBook?: (offering?: WelperProfileDialogOffering, typeId?: string) => void;
  availabilityLabels?: WeeklyAvailabilityDisplayLabels;
  availabilityLocale?: string;
  labels: WelperProfileDialogLabels;
}) {
  const t = useTranslations("next.search");
  const searchLabels = useSearchLabels();
  const locale = useLocale();
  const name = welperShortName(profile);
  const offerings = profile?.serviceOfferings ?? [];
  const hasOfferings = offerings.length > 0;
  const needsChoice = offerings.length > 1 || (offerings[0]?.subcategories?.length ?? 0) > 1;

  const hasRating =
    typeof profile?.averageRating === "number" &&
    profile.averageRating > 0 &&
    typeof profile.reviewCount === "number" &&
    profile.reviewCount > 0;
  const responds =
    typeof profile?.responseTimeMinutes === "number"
      ? profile.responseTimeMinutes < 60
        ? labels.respondsInMinutes?.(profile.responseTimeMinutes)
        : labels.respondsInHours?.(Math.max(1, Math.round(profile.responseTimeMinutes / 60)))
      : null;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={
        loading || !profile ? (
          loading ? (
            labels.loading
          ) : (
            labels.loadFailed
          )
        ) : (
          <span className="nx-person-title">
            <Avatar src={profile.profilePhotoUrl} name={name} size={64} />
            <span className="nx-person-title-text">
              <span>{name}</span>
              {profile.verified === true ? (
                <Badge tone="green">
                  <ShieldCheck size={14} aria-hidden />
                  {labels.verifiedBadgePassed}
                </Badge>
              ) : null}
              {profile.isMinor === true && labels.minorBadge ? (
                <span title={labels.minorBadgeTooltip}>
                  <Badge tone="amber">{labels.minorBadge}</Badge>
                </span>
              ) : null}
            </span>
          </span>
        )
      }
      description={
        !loading && profile ? (
          <span className="nx-person-meta">
            <span className="nx-person-rating">
              <Star size={16} fill="currentColor" aria-hidden />
              {hasRating
                ? labels.ratingSummary?.((profile.averageRating ?? 0).toFixed(2), profile.reviewCount ?? 0)
                : labels.noReviewsYet}
            </span>
            {(profile.completedBookingsCount ?? 0) > 0 && (
              <span className="nx-person-fact">
                <BriefcaseBusiness size={16} aria-hidden />
                {labels.completedJobs?.(profile.completedBookingsCount ?? 0)}
              </span>
            )}
            {responds ? (
              <span className="nx-person-fact">
                <Clock size={16} aria-hidden />
                {responds}
              </span>
            ) : null}
          </span>
        ) : undefined
      }
      footer={
        <>
          {welperId && profile && !loading ? <UserSafetyMenu userId={welperId} name={name} /> : null}
          <Btn variant="secondary" onClick={() => onOpenChange(false)}>
            {labels.close}
          </Btn>
          {!loading && profile && onBook && hasOfferings && !needsChoice ? (
            <Btn onClick={() => onBook()}>{labels.bookNow}</Btn>
          ) : null}
        </>
      }
    >
      {loading ? (
        <div className="nx-col nx-gap-3" role="status" aria-busy="true" aria-label={labels.loading}>
          <Skeleton height={64} style={{ borderRadius: 14 }} />
          <Skeleton height={40} style={{ borderRadius: 14 }} />
          <Skeleton height={120} style={{ borderRadius: 14 }} />
        </div>
      ) : !profile ? (
        <Callout tone="amber" role="status">
          {labels.loadFailed}
        </Callout>
      ) : (
        <>
          {area && <strong>{t("serves", { area })}</strong>}

          {profile.weeklyAvailability && availabilityLabels ? (
            <WeekStrip
              availability={profile.weeklyAvailability}
              labels={availabilityLabels}
              locale={availabilityLocale}
            />
          ) : null}

          <section className="nx-dialog-section" aria-labelledby="nx-search-preview-services">
            <h3 id="nx-search-preview-services">{labels.services}</h3>
            {hasOfferings ? (
              <ul className="nx-offers">
                {offerings.map((offering) => (
                  <li key={offering.id} className="nx-offer">
                    <div className="nx-offer-head">
                      <span className="nx-offer-text">
                        <span className="nx-offer-name">{(offering.subcategories?.length ?? 0) > 1 ? t("chooseType") : offering.categoryName}</span>
                        {offering.parentCategoryName ? (
                          <span className="nx-small">{offering.parentCategoryName}</span>
                        ) : null}
                      </span>
                      <span className="nx-offer-price">
                        <span className="nx-offer-amount">
                          {formatHourlyRate(offering.hourlyRate, locale, searchLabels.filters.priceAmount)}
                        </span>
                        <span className="nx-small">{t("perHour")}</span>
                      </span>
                    </div>
                    {offering.serviceDescription ? (
                      <p className="nx-offer-desc">{offering.serviceDescription}</p>
                    ) : null}
                    <div className="nx-offer-foot">
                      <span className="nx-small">
                        {offering.experienceYears != null ? labels.experienceYears?.(offering.experienceYears) : null}
                      </span>
                      {onBook && offering.subcategories && offering.subcategories.length > 1 ? (
                        <div className="nx-col nx-gap-2">
                          {offering.subcategories.map((type) => (
                            <Btn key={type.id} variant="tint" onClick={() => onBook(offering, type.id)}>
                              {t("bookType", { service: type.name })}
                            </Btn>
                          ))}
                        </div>
                      ) : onBook ? (
                        <Btn size="sm" variant="tint" onClick={() => onBook(offering)}>
                          {labels.bookThisService}
                          <ArrowRight size={16} aria-hidden />
                        </Btn>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nx-muted nx-search-preview-note">{labels.noServicesListed}</p>
            )}
          </section>

          {profile.bio && <p className="nx-search-preview-bio">{profile.bio}</p>}
          {welperId ? <RecentReviews welperId={welperId} /> : null}
          <WorkPhotos photos={photos ?? []} />

          {welperId ? (
            <Link
              onNavigate={() => rememberProfileOrigin(welperId)}
              className="nx-link nx-search-preview-link"
              href={{ pathname: "/welper/" + encodeURIComponent(welperId), query: serviceScope ? { services: serviceScope } : {} }}
            >
              {t("seeFullProfile")}
              <ArrowRight size={16} aria-hidden />
            </Link>
          ) : null}
        </>
      )}
    </Dialog>
  );
}

function formatReviewDate(value: string, locale: ReturnType<typeof useDateFnsLocale>): string {
  try {
    return format(new Date(value), "MMM d, yyyy", { locale });
  } catch {
    return value;
  }
}

/** Up to five most recent customer reviews. Absent when the welper has none. */
function RecentReviews({ welperId }: { welperId: string }) {
  const t = useTranslations("next.search");
  const tProfile = useTranslations("publicWelperProfile");
  const dateLocale = useDateFnsLocale();
  const { data, isLoading, isError } = useWelperReviews(welperId, { limit: MAX_REVIEWS });
  // Only customer reviews count toward a welper's public rating.
  const reviews = (data?.data ?? []).filter((r) => r.reviewerType === "customer").slice(0, MAX_REVIEWS);
  const total = data?.total ?? 0;

  if (!isLoading && !isError && reviews.length === 0) return null;

  return (
    <section className="nx-dialog-section" aria-labelledby="nx-search-preview-reviews">
      <h3 id="nx-search-preview-reviews">{t("recentReviews")}</h3>
      {isError ? (
        <p className="nx-muted nx-search-preview-note" role="status">
          {t("reviewsLoadError")}
        </p>
      ) : isLoading ? (
        <div className="nx-col nx-gap-2" role="status" aria-busy="true">
          <Skeleton height={56} style={{ borderRadius: 12 }} />
          <Skeleton height={56} style={{ borderRadius: 12 }} />
        </div>
      ) : (
        <ul className="nx-reviews">
          {reviews.map((review) => (
            <li key={review.id} className="nx-review">
              <span className="nx-review-head">
                <Stars value={review.rating} label={`${review.rating} / 5`} />
                {/* Reviewer identity is not public, so the label is the same as on the public profile. */}
                <span className="nx-small">
                  {tProfile("welpcoCustomer")} · {formatReviewDate(review.createdAt, dateLocale)}
                </span>
              </span>
              {review.comment ? <p className="nx-review-text">{review.comment}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {!isError && total > reviews.length && reviews.length > 0 ? (
        <p className="nx-small nx-search-preview-note">
          {tProfile("showingReviews", { shown: reviews.length, total })}
        </p>
      ) : null}
    </section>
  );
}

/** A small grid of work photos; each opens a larger view. Absent when there are none. */
function WorkPhotos({ photos }: { photos: PublicPortfolioPhoto[] }) {
  const t = useTranslations("next.search");
  const tProfile = useTranslations("publicWelperProfile");
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  // A photo without a URL (storage not configured) is skipped rather than shown broken.
  const displayable = photos
    .filter((photo): photo is DisplayablePhoto => typeof photo.url === "string" && photo.url.length > 0)
    .slice(0, MAX_PHOTOS);
  if (displayable.length === 0) return null;

  const count = displayable.length;
  const current = openIndex != null ? displayable[openIndex] : undefined;
  const step = (delta: number) =>
    setOpenIndex((index) => (index == null ? index : (index + delta + count) % count));

  const handleKeyDown = (event: KeyboardEvent) => {
    if (count < 2) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  };

  return (
    <>
      <section className="nx-dialog-section" aria-labelledby="nx-search-preview-photos">
        <h3 id="nx-search-preview-photos">{tProfile("workPhotos")}</h3>
        <ul className="nx-search-photos">
          {displayable.map((photo, index) => (
            <li key={photo.id}>
              <button
                type="button"
                className="nx-search-photo"
                aria-label={
                  photo.caption
                    ? tProfile("viewPhotoCaption", { caption: photo.caption })
                    : tProfile("viewWorkPhoto", { index: index + 1 })
                }
                onClick={() => setOpenIndex(index)}
              >
                <Image
                  src={photo.url}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 520px) 50vw, 180px"
                  className="nx-search-photo-img"
                />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Dialog
        open={current !== undefined}
        onOpenChange={(next) => !next && setOpenIndex(null)}
        title={tProfile("workPhotos")}
        size="lg"
        onKeyDown={handleKeyDown}
      >
        {current && openIndex != null ? (
          <div className="nx-search-lightbox">
            <div className="nx-search-lightbox-frame">
              <Image
                key={current.id}
                src={current.url}
                alt={current.caption || tProfile("workPhotoAlt", { index: openIndex + 1 })}
                fill
                unoptimized
                sizes="(max-width: 640px) 100vw, 680px"
                className="nx-search-lightbox-img"
              />
            </div>
            <div className="nx-search-lightbox-bar">
              {count > 1 ? (
                <button type="button" className="nx-icon-btn" aria-label={t("previousPhoto")} onClick={() => step(-1)}>
                  <ChevronLeft size={20} aria-hidden />
                </button>
              ) : null}
              <p className="nx-search-lightbox-status" role="status">
                <span className="nx-small">{t("photoPosition", { index: openIndex + 1, total: count })}</span>
                {current.caption ? <span className="nx-search-lightbox-caption">{current.caption}</span> : null}
              </p>
              {count > 1 ? (
                <button type="button" className="nx-icon-btn" aria-label={t("nextPhoto")} onClick={() => step(1)}>
                  <ChevronRight size={20} aria-hidden />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
