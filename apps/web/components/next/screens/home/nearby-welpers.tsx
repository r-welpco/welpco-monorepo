"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { CANADIAN_POSTAL_CODE_REGEX } from "@welpco/validation";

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

/** "h2x1y4", "H2X-1Y4" → "H2X 1Y4". Null when it is not a Canadian postal code. */
export function normalizePostalCode(input: string | null | undefined): string | null {
  const compact = (input ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
  if (!CANADIAN_POSTAL_CODE_REGEX.test(compact)) return null;
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

/**
 * A first look at who is available around the customer's home postal code.
 * Hidden without a saved postal code, and when the search fails or finds
 * nobody (the search screen explains those).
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

  if (!enabled || !postal || search.isError) return null;
  const items = (search.data?.items ?? []).slice(0, SHOWN);
  if (!search.isPending && items.length === 0) return null;

  const searchHref = `/dashboard/search?postalCode=${encodeURIComponent(postal)}`;
  const rating = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <HomeGroup title={t("title")} right={<TextLink href={searchHref}>{t("seeAll")}</TextLink>}>
      {search.isPending ? (
        <div className="nx-card nx-home-nearby" role="status" aria-label={tCommon("loading")}>
          {[0, 1].map((row) => (
            <div key={row} className="nx-list-row">
              <Skeleton width={48} height={48} style={{ borderRadius: 999, flexShrink: 0 }} />
              <span className="nx-list-row-text">
                <Skeleton width="45%" height={18} />
                <Skeleton width="70%" height={16} />
              </span>
            </div>
          ))}
        </div>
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
              <li key={item.welperId}>
                <ListRow
                  href={searchHref}
                  leading={<Avatar src={item.profilePhotoUrl} name={name} size={48} />}
                  title={name}
                  detail={
                    <>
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
                      {service ? ` · ${service}` : null}
                    </>
                  }
                  right={
                    <span className="nx-home-nearby-price">
                      <span className="nx-strong">{price}</span>
                      <span className="nx-small">{tSearch("perHour")}</span>
                    </span>
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </HomeGroup>
  );
}
