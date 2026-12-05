"use client";

import { useState, type ComponentProps, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@welpco/ui/button";
import { Dialog, DialogContent } from "@welpco/ui/dialog";
import { Separator } from "@welpco/ui/separator";
import { ReviewList, WelperProfileDialog } from "@welpco/ui/platform";
import { useWelperReviews } from "@/lib/hooks/use-booking-review";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import type { PublicPortfolioPhoto } from "@/types";

const MAX_REVIEWS = 5;
const MAX_PHOTOS = 6;

type DisplayablePhoto = PublicPortfolioPhoto & { url: string };

type WelperPreviewDialogProps = Omit<ComponentProps<typeof WelperProfileDialog>, "extraContent"> & {
  /** Welper whose reviews are listed; null while the dialog is closed. */
  welperId: string | null;
  /** Public (approved) portfolio photos from the public profile payload. */
  photos?: PublicPortfolioPhoto[] | null;
};

/**
 * The shared welper profile dialog, plus what the v2 search preview adds below
 * the services: recent reviews, work photos and a link to the full profile.
 */
export function WelperPreviewDialog({ welperId, photos, ...dialogProps }: WelperPreviewDialogProps) {
  return (
    <WelperProfileDialog
      {...dialogProps}
      extraContent={welperId ? <PreviewExtras welperId={welperId} photos={photos ?? []} /> : undefined}
    />
  );
}

function PreviewExtras({ welperId, photos }: { welperId: string; photos: PublicPortfolioPhoto[] }) {
  const t = useTranslations("next.search");
  return (
    <>
      <RecentReviews welperId={welperId} />
      <WorkPhotos photos={photos} />
      <Separator size="4" />
      <Link className="nx-link nx-focusable nx-search-preview-link" href={`/welper/${encodeURIComponent(welperId)}`}>
        {t("seeFullProfile")}
      </Link>
    </>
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
    <>
      <Separator size="4" />
      <section className="nx-search-preview-section" aria-labelledby="nx-search-preview-reviews">
        <h3 id="nx-search-preview-reviews" className="nx-h3">
          {t("recentReviews")}
        </h3>
        {isError ? (
          <p className="nx-muted nx-search-preview-note" role="status">
            {t("reviewsLoadError")}
          </p>
        ) : (
          <div aria-busy={isLoading}>
            <ReviewList
              loading={isLoading}
              reviews={reviews.map((r) => ({
                // Reviewer identity is not public, so the label is the same as on the public profile.
                reviewerName: tProfile("welpcoCustomer"),
                rating: r.rating,
                comment: r.comment ?? undefined,
                date: formatReviewDate(r.createdAt, dateLocale),
              }))}
            />
          </div>
        )}
        {!isError && total > reviews.length && reviews.length > 0 ? (
          <p className="nx-small nx-search-preview-note">
            {tProfile("showingReviews", { shown: reviews.length, total })}
          </p>
        ) : null}
      </section>
    </>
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
      <Separator size="4" />
      <section className="nx-search-preview-section" aria-labelledby="nx-search-preview-photos">
        <h3 id="nx-search-preview-photos" className="nx-h3">
          {tProfile("workPhotos")}
        </h3>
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

      <Dialog open={current !== undefined} onOpenChange={(open) => !open && setOpenIndex(null)}>
        <DialogContent
          title={tProfile("workPhotos")}
          closeButtonLabel={t("closePhoto")}
          aria-describedby={undefined}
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
                  sizes="(max-width: 640px) 100vw, 600px"
                  className="nx-search-lightbox-img"
                />
              </div>
              <div className="nx-search-lightbox-bar">
                {count > 1 ? (
                  <Button variant="soft" color="gray" size="3" aria-label={t("previousPhoto")} onClick={() => step(-1)}>
                    <ChevronLeft size={16} aria-hidden />
                  </Button>
                ) : null}
                <p className="nx-search-lightbox-status" role="status">
                  <span className="nx-small">{t("photoPosition", { index: openIndex + 1, total: count })}</span>
                  {current.caption ? <span className="nx-search-lightbox-caption">{current.caption}</span> : null}
                </p>
                {count > 1 ? (
                  <Button variant="soft" color="gray" size="3" aria-label={t("nextPhoto")} onClick={() => step(1)}>
                    <ChevronRight size={16} aria-hidden />
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
