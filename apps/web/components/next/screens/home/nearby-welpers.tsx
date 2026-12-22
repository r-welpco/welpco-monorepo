"use client";

import { rememberProfileOrigin, useRestoreProfileCard } from "@/lib/search/profile-return";
import { useMemo, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { normalizePostalCode } from "@/lib/search/area";

import { Avatar, ListRow, Skeleton, TextLink } from "@/components/next/ui";
import { maskCustomerWelperName } from "@/lib/display-name";
import { useSearchServices } from "@/lib/hooks/use-service-discovery";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useSearchLabels } from "@/lib/i18n/use-dashboard-labels";
import { localizeCategoryOptionLabel } from "@/lib/utils/category-utils";

import { HomeGroup } from "./home-parts";

const SHOWN = 3;
/** Same page size, sort and country default as the search screen, so both share one cached query. */
const SEARCH_LIMIT = 12;
const SEARCH_COUNTRY_CODE =
  typeof process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE === "string" &&
  process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim() !== ""
    ? process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim()
    : "CA";

/**
 * A first look at who is available around the customer's home postal code.
 * Show a distinct empty or unavailable state for the chosen area.
 */
export function NearbyWelpers({
  postalCode,
  enabled,
}: {
  /** The customer's saved home postal code, as stored on their profile. */
  postalCode: string | null | undefined;
  /** Search is only open to verified emails, as on the search screen. */
  enabled: boolean;
}) {
  const t = useTranslations("next.home.nearby");
  const tSearch = useTranslations("next.search");
  const tCommon = useTranslations("next.shell.common");
  const labels = useSearchLabels();
  const locale = useLocale();
  const categoryDisplayName = useCategoryDisplayName();

  const postal = normalizePostalCode(postalCode);
  const params = useMemo(
    () => ({
      countryCode: postal ? SEARCH_COUNTRY_CODE : undefined,
      postalCode: postal ?? undefined,
      page: 1,
      limit: SEARCH_LIMIT,
      sort: "relevance" as const,
    }),
    [postal],
  );
  const search = useSearchServices(params, enabled && !!postal);

  if (!enabled || !postal) return null;
  const items = (search.data?.items ?? []).slice(0, SHOWN);

  const searchHref = `/dashboard/search?postalCode=${encodeURIComponent(postal)}`;
  const rating = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <HomeGroup title={t("area", { postal })} right={<TextLink href={searchHref}>{t("seeAll")}</TextLink>}>
      {search.isPending || search.isPlaceholderData ? (
        <div className="nx-card nx-home-nearby" role="status" aria-label={tCommon("loading")}>
          {[0, 1, 2].map((row) => (
            <div key={row} className="nx-list-row">
              <Skeleton width={48} height={48} style={{ borderRadius: 999, flexShrink: 0 }} />
              <span className="nx-list-row-text">
                <Skeleton width="45%" height={18} />
                <Skeleton width="70%" height={16} />
              </span>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="nx-card nx-muted nx-home-area-note" role="status">
          {t(search.isError ? "failed" : "empty")}
        </p>
      ) : (
        <ul className="nx-card nx-home-plain-list nx-home-nearby">
          {items.map((item) => {
            const name = maskCustomerWelperName(item.name);
            const service = localizeCategoryOptionLabel(categoryDisplayName, item.title);
            const reviews = item.reviewCount ?? 0;
            // Zero reviews is not a zero-star welper: only show a rating backed by reviews.
            const hasRating = (item.rating ?? 0) > 0 && reviews > 0;
            const price = Number.isInteger(item.hourlyRate)
              ? labels.filters.priceAmount(item.hourlyRate)
              : new Intl.NumberFormat(locale, {
                  style: "currency",
                  currency: "CAD",
                  currencyDisplay: "narrowSymbol",
                }).format(item.hourlyRate);
            return (
              <NearbyRow key={item.welperId} id={item.welperId}>
                <ListRow
                  href={"/welper/" + encodeURIComponent(item.welperId) + "?from=home"}
                  onClick={() => rememberProfileOrigin(item.welperId)}
                  leading={<Avatar src={item.profilePhotoUrl} name={name} size={56} />}
                  title={name}
                  detail={
                    <>
                      {service && <span className="nx-home-nearby-service">{service}</span>}
                      {hasRating ? (
                        <>
                          <span className="nx-sr">
                            {labels.card.ratedAria(item.rating ?? 0, reviews)}
                          </span>
                          <span aria-hidden>
                            <Star
                              size={14}
                              className="nx-home-nearby-star"
                              fill="currentColor"
                              style={{ verticalAlign: "-2px" }}
                            />{" "}
                            {rating.format(item.rating ?? 0)}
                            {" · "}
                            {tSearch("reviews", { count: reviews })}
                          </span>
                        </>
                      ) : (
                        labels.card.noReviewsYet
                      )}
                    </>
                  }
                  right={
                    <span className="nx-home-nearby-price">
                      <span className="nx-strong">{price}</span>
                      <span className="nx-small">{tSearch("perHour")}</span>
                    </span>
                  }
                />
              </NearbyRow>
            );
          })}
        </ul>
      )}
    </HomeGroup>
  );
}

function NearbyRow({ id, children }: { id: string; children: ReactNode }) {
  useRestoreProfileCard(id);
  return <li id={"provider-" + id}>{children}</li>;
}
