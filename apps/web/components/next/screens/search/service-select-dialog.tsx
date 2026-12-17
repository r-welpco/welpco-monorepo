"use client";

import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import type {
  ServiceSelectionDialogLabels,
  WelperProfileDialogOffering,
  WelperProfileDialogProfile,
} from "@welpco/ui/platform";

import { Avatar, Callout, Skeleton } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { useSearchLabels } from "@/lib/i18n/use-dashboard-labels";
import { formatHourlyRate, welperShortName } from "./helpers";

/** Pick which of a Welper's services to book: each service is one large button. */
export function ServiceSelectDialog({
  open,
  onOpenChange,
  profile,
  loading = false,
  onSelect,
  labels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: WelperProfileDialogProfile | null;
  loading?: boolean;
  /** The parent goes to the booking page and closes the dialog. */
  onSelect: (offering: WelperProfileDialogOffering) => void;
  labels: ServiceSelectionDialogLabels;
}) {
  const t = useTranslations("next.search");
  const searchLabels = useSearchLabels();
  const locale = useLocale();
  const name = welperShortName(profile);
  const offerings = profile?.serviceOfferings ?? [];
  const onlyOption = !loading && offerings.length === 1 ? offerings[0] : undefined;
  useEffect(() => {
    if (open && onlyOption) onSelect(onlyOption);
  }, [open, onlyOption, onSelect]);
  if (onlyOption) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={loading ? labels.loading : labels.title}
      description={loading ? undefined : labels.description?.(name)}
    >
      {loading ? (
        <div className="nx-col nx-gap-3" role="status" aria-busy="true" aria-label={labels.loading}>
          <Skeleton height={48} style={{ borderRadius: 14 }} />
          <Skeleton height={88} style={{ borderRadius: 14 }} />
          <Skeleton height={88} style={{ borderRadius: 14 }} />
        </div>
      ) : !profile ? (
        <Callout tone="amber" role="status">
          {labels.loadFailed}
        </Callout>
      ) : (
        <>
          <div className="nx-row nx-gap-3">
            <Avatar src={profile.profilePhotoUrl} name={name} size={48} />
            <span className="nx-col" style={{ gap: 2, minWidth: 0 }}>
              <span className="nx-strong">{name}</span>
              <span className="nx-small">{labels.servicesAvailable?.(offerings.length)}</span>
            </span>
          </div>
          {offerings.length === 0 ? (
            <p className="nx-muted nx-search-preview-note">{labels.noServices}</p>
          ) : (
            <ul className="nx-offers">
              {offerings.map((offering) => (
                <li key={offering.id}>
                  <button type="button" className="nx-offer nx-offer-pick" onClick={() => onSelect(offering)}>
                    <span className="nx-offer-head">
                      <span className="nx-offer-text">
                        {offering.parentCategoryName ? (
                          <span className="nx-small">{offering.parentCategoryName}</span>
                        ) : null}
                        <span className="nx-offer-name">{offering.subcategories?.length ? offering.subcategories.map((type) => type.name).join(" · ") : offering.categoryName}</span>
                      </span>
                      <span className="nx-offer-price">
                        <span className="nx-offer-amount">
                          {formatHourlyRate(offering.hourlyRate, locale, searchLabels.filters.priceAmount)}
                        </span>
                        <span className="nx-small">{t("perHour")}</span>
                      </span>
                    </span>
                    {offering.serviceDescription ? (
                      <span className="nx-offer-desc nx-offer-clamp">{offering.serviceDescription}</span>
                    ) : null}
                    <span className="nx-offer-foot">
                      <span className="nx-small">
                        {offering.experienceYears != null && offering.experienceYears > 0
                          ? labels.experienceYears?.(offering.experienceYears)
                          : null}
                      </span>
                      <span className="nx-offer-go">
                        {labels.bookThisService}
                        <ChevronRight size={16} aria-hidden />
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Dialog>
  );
}
