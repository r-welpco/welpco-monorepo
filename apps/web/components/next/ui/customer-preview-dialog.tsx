"use client";

import { Briefcase, CalendarDays, CheckCircle2, ClipboardList, Star, type LucideIcon } from "lucide-react";
import { useLocale } from "next-intl";

import { Avatar, Badge, Callout, Skeleton } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { useCustomerPublicSummary } from "@/lib/hooks/use-customer-summary";
import { useCustomerPreviewLabels } from "@/lib/i18n/use-dashboard-labels";

function Tile({ Icon, label, value, wide }: { Icon: LucideIcon; label: string; value: string; wide?: boolean }) {
  return (
    <div className="nx-tile" data-wide={wide || undefined}>
      <span className="nx-tile-label">
        <Icon size={14} aria-hidden />
        {label}
      </span>
      <span className="nx-tile-value">{value}</span>
    </div>
  );
}

/**
 * Who the customer is, for a Welper deciding on a request: rating, how many
 * bookings they completed, how many jobs they posted and since when.
 */
export function CustomerPreviewDialog({
  customerId,
  open,
  onOpenChange,
  fallbackName,
  fallbackPhotoUrl,
}: {
  customerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Shown while loading or if the summary request fails. */
  fallbackName?: string;
  fallbackPhotoUrl?: string | null;
}) {
  const labels = useCustomerPreviewLabels();
  const locale = useLocale();
  const { data, isPending, isError } = useCustomerPublicSummary(customerId, open);
  const loading = isPending && !data;

  const displayName = data?.displayName ?? fallbackName ?? labels.unknownName;
  const photoUrl = data?.photoUrl ?? fallbackPhotoUrl ?? undefined;
  const hasRating =
    !!data && typeof data.averageRating === "number" && data.averageRating > 0 && data.reviewCount > 0;
  const memberSince = data?.memberSince
    ? new Date(data.memberSince).toLocaleDateString(locale, { year: "numeric", month: "long" })
    : null;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={
        <span className="nx-person-title">
          <Avatar src={photoUrl} name={displayName} size={56} tone="cream" />
          <span>{displayName}</span>
        </span>
      }
      description={
        data ? (
          <span className="nx-person-meta">
            {hasRating ? (
              <span className="nx-person-rating">
                <Star size={16} fill="currentColor" aria-hidden />
                {labels.ratingLine((data.averageRating ?? 0).toFixed(2), data.reviewCount)}
              </span>
            ) : (
              <span>{labels.noReviews}</span>
            )}
            {typeof data.profileComplete === "boolean" ? (
              <Badge tone={data.profileComplete ? "green" : "gray"}>
                {data.profileComplete ? <CheckCircle2 size={12} aria-hidden /> : null}
                {data.profileComplete ? labels.profileComplete : labels.profileIncomplete}
              </Badge>
            ) : null}
          </span>
        ) : undefined
      }
    >
      {loading ? (
        <div className="nx-tiles" role="status" aria-busy="true">
          <Skeleton height={72} style={{ borderRadius: 14 }} />
          <Skeleton height={72} style={{ borderRadius: 14 }} />
          <Skeleton height={72} style={{ borderRadius: 14, gridColumn: "1 / -1" }} />
        </div>
      ) : isError || !data ? (
        <Callout tone="amber" role="status">
          {labels.loadFailed}
        </Callout>
      ) : (
        <section className="nx-col nx-gap-3" aria-label={labels.statsHeading}>
          <span className="nx-dialog-kicker">{labels.statsHeading}</span>
          <div className="nx-tiles">
            <Tile Icon={ClipboardList} label={labels.completedBookings} value={String(data.completedBookingsCount)} />
            <Tile Icon={Briefcase} label={labels.jobPosts} value={String(data.jobPostingsCount)} />
            {memberSince ? <Tile Icon={CalendarDays} label={labels.memberSince} value={memberSince} wide /> : null}
          </div>
        </section>
      )}
    </Dialog>
  );
}
