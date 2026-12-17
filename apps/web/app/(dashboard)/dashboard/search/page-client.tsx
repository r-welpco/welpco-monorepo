"use client";

import { serviceSelection, matchingOfferings } from "@welpco/domain";
import { ServiceChoices } from "@/components/features/marketplace/service-choices";
import { useCallback, useMemo, useState, useEffect, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Box } from "@welpco/ui/box";
import { Flex } from "@welpco/ui/flex";
import { Grid } from "@welpco/ui/grid";
import { Container } from "@welpco/ui/container";
import {
  SearchHero,
  SearchFiltersSidebar,
  SearchResultsToolbar,
  SearchResultsList,
  SearchEmptyState,
  WelperProfileCardCompact,
  SEARCH_PRICE_MAX,
  SEARCH_PRICE_MIN,
  type SearchFiltersSidebarState,
  type SearchPriceRange,
  type SearchResultsViewMode,
  type WelperProfileDialogProfile,
  type WelperProfileDialogOffering,
} from "@welpco/ui/platform";

const WelperProfileDialog = dynamic(
  () => import("@welpco/ui/platform").then((m) => ({ default: m.WelperProfileDialog })),
  { ssr: false }
);

const ServiceSelectionDialog = dynamic(
  () => import("@welpco/ui/platform").then((m) => ({ default: m.ServiceSelectionDialog })),
  { ssr: false }
);
import { useSearchServices, useDiscoveryCategories, usePublicWelperProfile } from "@/lib/hooks/use-service-discovery";
import { reverseGeocode } from "@/lib/services/geocode.service";
import { ApiClientError } from "@/lib/api/client";
import { useBookingReadinessGate } from "@/lib/hooks/use-booking-readiness-gate";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { verificationHref } from "@/lib/auth/verification-href";
import {
  localizeCategoryOptionLabel,
  localizeCategoryOptions,
  transformCategoriesToOptions,
  validateCategoryId,
} from "@/lib/utils/category-utils";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { localizeWelperDialogProfile } from "@/lib/utils/localize-welper-dialog-profile";
import type { SearchResultItem } from "@/types";
import { maskCustomerWelperName, publicWelperDisplayName } from "@/lib/display-name";
import {
  useMarketplaceLabels,
  useSearchLabels,
  useWelperAvailabilityDisplayLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useLocale } from "next-intl";
import { SearchWhenFilter } from "@/components/features/search/search-when-filter";
import { readWhenFilter, whenFilterParams, type WhenFilter } from "@/lib/search/when-filter";
import { Button } from "@welpco/ui/button";
import { IconButton } from "@welpco/ui/icon-button";
import { Text } from "@welpco/ui/text";
import { Heading } from "@welpco/ui/heading";
import { Callout } from "@welpco/ui/callout";
import { Card } from "@welpco/ui/card";
import { Link as UiLink } from "@welpco/ui/link";
import { Badge } from "@welpco/ui/badge";
import { SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { ChevronLeft, ChevronRight, SlidersHorizontal, ChevronDown, ChevronUp } from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import styles from "./search.module.css";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
/** Default for postal forward-geocode disambiguation (BFF `countryCode`); not used as a search filter. */
const DEFAULT_SEARCH_COUNTRY_CODE =
  typeof process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE === "string" &&
  process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim() !== ""
    ? process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim()
    : "CA";

function mapToWelperProfileDialogProfile(
  data: {
    welperId: string;
    displayName?: string;
    firstName: string | null;
    lastName: string | null;
    bio: string | null;
    profilePhotoUrl: string | null;
    serviceOfferings?: Array<{
      id: string;
      serviceCategoryId: string;
      subcategoryIds?: string[];
      subcategories?: Array<{ id: string; name: string }>;
      categoryName: string;
      parentCategoryName?: string | null;
      serviceDescription: string | null;
      hourlyRate: number;
      experienceYears?: number | null;
    }> | null;
    weeklyAvailability?: {
      days: boolean[];
      adHocOnly: boolean;
    };
    verified?: boolean;
    isMinor?: boolean;
    averageRating?: number | null;
    reviewCount?: number;
    completedBookingsCount?: number;
    responseTimeMinutes?: number | null;
  } | null, scope?: string
): WelperProfileDialogProfile | null {
  if (!data) return null;
  return {
    welperId: data.welperId,
    displayName: publicWelperDisplayName(data),
    firstName: data.firstName,
    lastName: data.lastName,
    bio: data.bio,
    profilePhotoUrl: data.profilePhotoUrl,
    verified: data.verified === true ? true : undefined,
    isMinor: data.isMinor === true ? true : undefined,
    averageRating: data.averageRating,
    reviewCount: data.reviewCount,
    completedBookingsCount: data.completedBookingsCount,
    responseTimeMinutes: data.responseTimeMinutes,
    serviceOfferings: matchingOfferings(data.serviceOfferings ?? [], scope).map((o) => ({
      id: o.id,
      serviceCategoryId: o.serviceCategoryId,
      subcategoryIds: o.subcategoryIds,
      subcategories: o.subcategories,
      categoryName: o.categoryName,
      parentCategoryName: o.parentCategoryName ?? undefined,
      serviceDescription: o.serviceDescription ?? "",
      hourlyRate: o.hourlyRate,
      experienceYears: o.experienceYears ?? 0,
    })),
    weeklyAvailability: data.weeklyAvailability,
  };
}

export default function DashboardSearchPageClient() {
  const router = useRouter();
  const { data: session } = useSession();
  const bookingGate = useBookingReadinessGate();
  const emailVerified = session?.user?.emailVerified === true;
  const searchAllowed = emailVerified;
  const sessionEmail = session?.user?.email ?? undefined;
  const marketplaceLabels = useMarketplaceLabels();
  const searchLabels = useSearchLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const availabilityLabels = useWelperAvailabilityDisplayLabels();
  const locale = useLocale();
  const searchParams = useSearchParams();

  const q = searchParams.get("q") ?? undefined;
  const categoryId = searchParams.get("categoryId") ?? undefined;
  const { data: categoriesData } = useDiscoveryCategories(false);
  const selection = useMemo(() => serviceSelection(categoriesData, categoryId), [categoriesData, categoryId]);
  const scope = selection.scope;
  const postalCode = searchParams.get("postalCode") ?? undefined;
  const latParam = searchParams.get("latitude");
  const lngParam = searchParams.get("longitude");
  const latitude = latParam != null && latParam !== "" ? parseFloat(latParam) : undefined;
  const longitude = lngParam != null && lngParam !== "" ? parseFloat(lngParam) : undefined;
  const validLat = typeof latitude === "number" && !Number.isNaN(latitude) && latitude >= -90 && latitude <= 90;
  const validLng = typeof longitude === "number" && !Number.isNaN(longitude) && longitude >= -180 && longitude <= 180;
  const searchLat = validLat ? latitude : undefined;
  const searchLng = validLng ? longitude : undefined;
  const minPriceParam = searchParams.get("minPrice");
  const maxPriceParam = searchParams.get("maxPrice");
  const minRatingParam = searchParams.get("minRating");
  const minPrice = minPriceParam != null && minPriceParam !== "" ? parseInt(minPriceParam, 10) : undefined;
  const maxPrice = maxPriceParam != null && maxPriceParam !== "" ? parseInt(maxPriceParam, 10) : undefined;
  const minRating = minRatingParam != null && minRatingParam !== "" ? parseFloat(minRatingParam) : undefined;
  const validMinPrice = typeof minPrice === "number" && !Number.isNaN(minPrice) && minPrice >= 0;
  const validMaxPrice = typeof maxPrice === "number" && !Number.isNaN(maxPrice) && maxPrice >= 0;
  const validMinRating = typeof minRating === "number" && !Number.isNaN(minRating) && minRating >= 0 && minRating <= 5;
  const searchMinPrice = validMinPrice ? minPrice : undefined;
  const searchMaxPrice = validMaxPrice ? maxPrice : undefined;
  const searchMinRating = validMinRating ? minRating : undefined;
  const verifiedOnly = searchParams.get("verifiedOnly") === "true";
  const whenDate = searchParams.get("date");
  const whenStart = searchParams.get("startTime");
  const whenEnd = searchParams.get("endTime");
  const when = useMemo(
    () => readWhenFilter(new URLSearchParams({ date: whenDate ?? "", startTime: whenStart ?? "", endTime: whenEnd ?? "" })),
    [whenDate, whenStart, whenEnd],
  );
  const parsedPage = parseInt(searchParams.get("page") ?? String(DEFAULT_PAGE), 10);
  const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : DEFAULT_PAGE;
  const sortParam = searchParams.get("sort");
  const sort = (sortParam === "price" ? "price" : sortParam === "distance" ? "distance" : "relevance") as "relevance" | "price" | "distance";

  const [isPending, startTransition] = useTransition();
  const [viewMode, setViewMode] = useState<SearchResultsViewMode>("grid");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Local state for postal code input so we don't push to URL on every keystroke (avoids focus loss)
  const [localPostalCode, setLocalPostalCode] = useState(postalCode ?? "");

  const hasSearchCenter =
    (searchLat != null && searchLng != null) || !!postalCode?.trim();

  const [profileDialogWelperId, setProfileDialogWelperId] = useState<string | null>(null);
  const { data: profileDialogData, isLoading: profileDialogLoading } = usePublicWelperProfile(
    profileDialogWelperId ?? undefined,
    !!profileDialogWelperId
  );
  const profileDialogProfile = useMemo(
    () =>
      localizeWelperDialogProfile(
        mapToWelperProfileDialogProfile(profileDialogData ?? null, scope),
        categoryDisplayName,
      ),
    [profileDialogData, categoryDisplayName, scope],
  );

  const [serviceSelectionWelperId, setServiceSelectionWelperId] = useState<string | null>(null);
  const { data: serviceSelectionProfileData, isLoading: serviceSelectionProfileLoading } =
    usePublicWelperProfile(serviceSelectionWelperId ?? undefined, !!serviceSelectionWelperId);
  const serviceSelectionProfile = useMemo(
    () =>
      localizeWelperDialogProfile(
        mapToWelperProfileDialogProfile(serviceSelectionProfileData ?? null, scope),
        categoryDisplayName,
      ),
    [serviceSelectionProfileData, categoryDisplayName, scope],
  );

  const params = useMemo(
    () => ({
      q,
      categoryId,
      countryCode: postalCode?.trim() ? DEFAULT_SEARCH_COUNTRY_CODE : undefined,
      postalCode: postalCode?.trim() || undefined,
      latitude: searchLat,
      longitude: searchLng,
      minPrice: searchMinPrice,
      maxPrice: searchMaxPrice,
      minRating: searchMinRating,
      verifiedOnly: verifiedOnly || undefined,
      ...whenFilterParams(when),
      page,
      limit: DEFAULT_LIMIT,
      sort,
    }),
    [q, categoryId, postalCode, searchLat, searchLng, searchMinPrice, searchMaxPrice, searchMinRating, verifiedOnly, when, page, sort]
  );

  const { data, isLoading, isFetching, isError, error, refetch } = useSearchServices(
    params,
    hasSearchCenter && searchAllowed
  );

  const isGeocodingUnavailable =
    isError &&
    error &&
    typeof error === "object" &&
    (error as { statusCode?: number; code?: string }).statusCode === 503 &&
    (error as { code?: string }).code === "GEOCODING_API_DISABLED";
  const postalError =
    isError &&
    error &&
    typeof error === "object" &&
    ((error as { statusCode?: number }).statusCode === 400 || isGeocodingUnavailable);

  const updateParams = useCallback(
    (updates: Record<string, string | number | boolean | undefined>) => {
      startTransition(() => {
        const next = new URLSearchParams(searchParams.toString());
        for (const [key, value] of Object.entries(updates)) {
          if (value === undefined || value === "" || value === false) {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        }
        router.push(`/dashboard/search?${next.toString()}`);
      });
    },
    [router, searchParams, startTransition]
  );

  const handleCategoryChange = useCallback(
    (id: string | undefined) => {
      updateParams({ categoryId: id, page: undefined });
    },
    [updateParams]
  );

  const handleSortChange = useCallback(
    (s: "relevance" | "price" | "distance") => {
      updateParams({ sort: s, page: undefined });
    },
    [updateParams]
  );

  const handleWhenChange = useCallback(
    (next: WhenFilter) => {
      updateParams({
        date: next.date || undefined,
        startTime: next.date ? next.startTime || undefined : undefined,
        endTime: next.date ? next.endTime || undefined : undefined,
        page: undefined,
      });
    },
    [updateParams],
  );

  const handleResetFilters = useCallback(() => {
    setLocalPostalCode(""); // Reset local input state too
    updateParams({
      date: undefined,
      startTime: undefined,
      endTime: undefined,
      q: undefined,
      categoryId: undefined,
      latitude: undefined,
      longitude: undefined,
      postalCode: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      minRating: undefined,
      verifiedOnly: undefined,
      page: undefined,
    });
  }, [updateParams]);

  const handleClearSearchAndFilters = handleResetFilters;

  // Derive price range and rating for sidebar from URL (so price/rating filters are applied to API)
  const priceRangeFromUrl = useMemo((): SearchPriceRange => {
    const clamp = (amount: number) =>
      Math.min(SEARCH_PRICE_MAX, Math.max(SEARCH_PRICE_MIN, amount));
    const min = searchMinPrice != null ? clamp(searchMinPrice) : SEARCH_PRICE_MIN;
    const max = searchMaxPrice != null ? clamp(searchMaxPrice) : SEARCH_PRICE_MAX;
    return min <= max ? [min, max] : [max, min];
  }, [searchMinPrice, searchMaxPrice]);

  const ratingFromUrl = useMemo((): SearchFiltersSidebarState["rating"] => {
    if (searchMinRating === 4) return "4";
    if (searchMinRating === 4.5) return "4.5";
    if (searchMinRating === 5) return "5";
    return "any";
  }, [searchMinRating]);

  const filterStateFromUrl = useMemo(
    (): SearchFiltersSidebarState => ({
      priceRange: priceRangeFromUrl,
      rating: ratingFromUrl,
    }),
    [priceRangeFromUrl, ratingFromUrl]
  );

  const handlePriceRangeChange = useCallback(
    ([min, max]: SearchPriceRange) => {
      updateParams({
        minPrice: min > SEARCH_PRICE_MIN ? min : undefined,
        // The top of the scale means "and up", so it drops the ceiling entirely.
        maxPrice: max < SEARCH_PRICE_MAX ? max : undefined,
        page: undefined,
      });
    },
    [updateParams]
  );

  const handleRatingChange = useCallback(
    (rating: SearchFiltersSidebarState["rating"]) => {
      if (rating === "any") {
        updateParams({ minRating: undefined, page: undefined });
      } else {
        updateParams({ minRating: parseFloat(rating), page: undefined });
      }
    },
    [updateParams]
  );

  const handleVerifiedOnlyChange = useCallback(
    (value: boolean) => {
      updateParams({ verifiedOnly: value || undefined, page: undefined });
    },
    [updateParams]
  );

  const handlePostalSubmit = useCallback(
    (postal: string) => {
      const trimmed = postal?.trim();
      updateParams({
        postalCode: trimmed || undefined,
        page: undefined,
      });
    },
    [updateParams]
  );

  // Only update local state while typing; URL is updated on submit (handlePostalSubmit) to avoid focus loss
  const handlePostalChange = useCallback((code: string) => {
    setLocalPostalCode(code);
  }, []);

  const handleKeywordChange = useCallback(
    (value: string | undefined) => {
      updateParams({ q: value, page: undefined });
    },
    [updateParams]
  );

  // Category options: parents plus subcategories (subcategories shown as "Parent · Sub" so users can filter by subcategory)
  // Optimized with utility function to avoid multiple filter passes
  const categoryOptions = useMemo(
    () =>
      localizeCategoryOptions(
        transformCategoriesToOptions(categoriesData),
        categoryDisplayName,
      ),
    [categoriesData, categoryDisplayName],
  );

  // Validate categoryId: if not in categoryOptions, clear it
  const validCategoryId = useMemo(
    () => validateCategoryId(categoryId, categoryOptions),
    [categoryId, categoryOptions]
  );

  useEffect(() => {
    if (categoryId && validCategoryId !== categoryId) {
      updateParams({ categoryId: undefined });
    }
  }, [categoryId, validCategoryId, updateParams]);

  // Clear postal code from URL when geocoding fails (400 error)
  // Sync local postal code from URL when URL changes (e.g. after submit, or "Use my location")
  useEffect(() => {
    setLocalPostalCode(postalCode ?? "");
  }, [postalCode]);

  useEffect(() => {
    if (postalError && postalCode) {
      const timer = setTimeout(() => {
        updateParams({ postalCode: undefined });
      }, 3000); // Clear after 3 seconds to give user time to read error
      return () => clearTimeout(timer);
    }
  }, [postalError, postalCode, updateParams]);

  const handleUseMyLocation = useCallback(() => {
    if (!navigator?.geolocation) {
      setLocationError(searchLabels.geolocationUnsupported);
      return;
    }
    setLocationError(null);
    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        try {
          const result = await reverseGeocode(lat, lng);
          const postal = result.postalCode ?? undefined;
          updateParams({
            postalCode: postal,
            latitude: lat,
            longitude: lng,
            page: undefined,
          });
        } catch (err) {
          if (err instanceof ApiClientError && err.code === "GEOCODING_API_DISABLED") {
            setLocationError(
              searchLabels.geocodingUnavailable
            );
          } else {
            setLocationError(searchLabels.addressLookupFailed);
          }
          updateParams({
            latitude: lat,
            longitude: lng,
            page: undefined,
          });
        } finally {
          setLocationLoading(false);
        }
      },
      () => {
        setLocationError(searchLabels.locationDenied);
        setLocationLoading(false);
      },
      { timeout: 15000, maximumAge: 300000, enableHighAccuracy: false }
    );
  }, [updateParams]);

  const openProfileDialog = useCallback((welperId: string) => {
    setProfileDialogWelperId(welperId);
  }, []);
  const openServiceSelection = useCallback((welperId: string) => {
    setProfileDialogWelperId(null);
    setServiceSelectionWelperId(welperId);
  }, []);
  const closeServiceSelection = useCallback(() => {
    setServiceSelectionWelperId(null);
  }, []);
  const handleServiceSelect = useCallback(
    (offering: WelperProfileDialogOffering) => {
      if (!serviceSelectionWelperId) return;
      const params = new URLSearchParams({ welperId: serviceSelectionWelperId, offeringId: offering.id });
      if (offering.subcategories?.length === 1) params.set("typeId", offering.subcategories[0]!.id);
      bookingGate.requestBookingNavigation("/dashboard/booking/new?" + params);
      setServiceSelectionWelperId(null);
    },
    [bookingGate, serviceSelectionWelperId],
  );

  const heroCategories = useMemo(() => {
    if (!categoriesData || !Array.isArray(categoriesData)) return [];
    return categoriesData
      .filter((c: { parentId?: string | null }) => !c.parentId)
      .slice(0, 10)
      .map((c: { id: string; name: string }) => ({
        id: c.id,
        label: categoryDisplayName(c.name),
      }));
  }, [categoriesData, categoryDisplayName]);

  const localizeSearchCategory = useCallback(
    (englishName: string) =>
      localizeCategoryOptionLabel(categoryDisplayName, englishName),
    [categoryDisplayName],
  );

  const cardItems = useMemo(() => {
    if (!data?.items) return [];
    return data.items.map((item: SearchResultItem) => ({
      welperId: item.welperId,
      name: maskCustomerWelperName(item.name),
      title: localizeSearchCategory(item.title),
      location:
        typeof item.distanceKm === "number"
          ? `${item.location} \u00B7 ${new Intl.NumberFormat(locale, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 }).format(item.distanceKm)}`
          : item.location,
      hourlyRate: item.hourlyRate,
      rating: item.rating ?? 0,
      reviews: item.reviewCount ?? 0,
      specialties: item.categories.map(localizeSearchCategory),
      imageUrl: item.profilePhotoUrl ?? undefined,
      verified: item.verified === true,
      verifiedBadgePassedLabel: searchLabels.card.verifiedBadgePassed,
      verifiedBadgeNotPassedLabel: searchLabels.card.verifiedBadgeNotPassed,
      isMinor: item.isMinor === true,
      minorBadgeLabel: searchLabels.profileDialog.minorBadge,
      minorBadgeTooltip: searchLabels.profileDialog.minorBadgeTooltip,
      weeklyAvailability: item.weeklyAvailability,
      availabilityLabels,
      availabilityLocale: locale,
      onView: () => openProfileDialog(item.welperId),
      onBook: () => openServiceSelection(item.welperId),
    }));
  }, [
    data?.items,
    availabilityLabels,
    locale,
    localizeSearchCategory,
    openProfileDialog,
    openServiceSelection,
    searchLabels.card.verifiedBadgePassed,
    searchLabels.card.verifiedBadgeNotPassed,
    searchLabels.profileDialog.minorBadge,
    searchLabels.profileDialog.minorBadgeTooltip,
  ]);

  const total = data?.total ?? 0;
  const pageSize = data?.limit ?? DEFAULT_LIMIT;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasNext = page < totalPages;
  const hasPrev = page > 1;
  const isPageTransition = isFetching && data != null && data.page !== page;
  const resultsMatchPage = data?.page === page;

  useEffect(() => {
    if (hasSearchCenter && data && total > 0 && page > totalPages) {
      updateParams({ page: totalPages });
    }
  }, [hasSearchCenter, data, total, page, totalPages, updateParams]);

  const showEmpty =
    searchAllowed &&
    hasSearchCenter &&
    !isLoading &&
    !isFetching &&
    !isError &&
    (total === 0 || (resultsMatchPage && cardItems.length === 0));
  const showResultCards =
    searchAllowed &&
    hasSearchCenter &&
    !isError &&
    resultsMatchPage &&
    cardItems.length > 0;
  const showResultLoading =
    searchAllowed &&
    hasSearchCenter &&
    !isError &&
    (isLoading || isPageTransition);
  const showResultsRegion =
    searchAllowed &&
    hasSearchCenter &&
    !isError &&
    !showEmpty &&
    (showResultCards || showResultLoading || total > 0);

  useEffect(() => {
    if (!hasSearchCenter || !searchAllowed) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [page, hasSearchCenter, searchAllowed]);
  const showLocationPrompt = !hasSearchCenter;

  const hasActiveFilters =
    searchMinPrice != null ||
    searchMaxPrice != null ||
    ratingFromUrl !== "any" ||
    !!validCategoryId ||
    !!q?.trim() ||
    verifiedOnly ||
    !!when.date;

  const filtersSidebar = (
    <SearchFiltersSidebar
      value={filterStateFromUrl}
      onChange={(next) => {
        const [nextMin, nextMax] = next.priceRange;
        const [currentMin, currentMax] = filterStateFromUrl.priceRange;
        if (nextMin !== currentMin || nextMax !== currentMax) handlePriceRangeChange(next.priceRange);
        if (next.rating !== filterStateFromUrl.rating) handleRatingChange(next.rating);
      }}
      onReset={handleResetFilters}
      categoryId={validCategoryId}
      onCategoryChange={handleCategoryChange}
      categoryOptions={categoryOptions}
      keyword={q ?? undefined}
      onKeywordChange={handleKeywordChange}
      showRadius={false}
      verifiedOnly={verifiedOnly}
      onVerifiedOnlyChange={handleVerifiedOnlyChange}
      layout="panel"
      labels={searchLabels.filters}
    />
  );

  return (
    <ErrorBoundary>
      <Container size="3" px={{ initial: "4", sm: "6" }}>
        <Flex direction="column" gap="6" style={{ width: "100%", minWidth: 0 }}>
          <WelperProfileDialog
            open={!!profileDialogWelperId}
            onOpenChange={(open) => !open && setProfileDialogWelperId(null)}
            profile={profileDialogProfile}
            loading={profileDialogLoading}
            availabilityLabels={availabilityLabels}
            availabilityLocale={locale}
            labels={searchLabels.profileDialog}
            onBook={() => {
              if (!searchAllowed || !profileDialogWelperId) return;
              openServiceSelection(profileDialogWelperId);
            }}
          />
          <ServiceSelectionDialog
            open={!!serviceSelectionWelperId}
            onOpenChange={(open) => !open && closeServiceSelection()}
            profile={serviceSelectionProfile}
            loading={serviceSelectionProfileLoading}
            labels={searchLabels.serviceDialog}
            onSelect={handleServiceSelect}
          />
          {bookingGate.dialogs}
          <Box>
            <Heading as="h1" size="7" mb="2">
              {searchLabels.pageTitle}
            </Heading>
            <Text as="p" size="2" color="gray" highContrast>
              {searchLabels.pageSubtitle}
            </Text>
          </Box>

          <Flex direction="column" gap="4" style={{ width: "100%", minWidth: 0 }}>
            {!searchAllowed ? (
              <Callout.Root color={SEMANTIC_COLOR.warning} variant="surface" role="status">
                <Flex direction="column" gap="3" align="start">
                  <Box>
                    <Text size="2" weight="medium" as="p" mb="1">
                      {searchLabels.emailVerificationRequired}
                    </Text>
                    <Text size="2" color="gray" highContrast as="p">
                      {searchLabels.emailVerificationDescription}
                    </Text>
                  </Box>
                  <Button size="2" variant="soft" color={SEMANTIC_COLOR.warning} asChild>
                    <Link href={verificationHref(sessionEmail ?? "", "/dashboard/search")}>
                      {searchLabels.verifyEmail}
                    </Link>
                  </Button>
                </Flex>
              </Callout.Root>
            ) : null}

            <Flex
              direction="column"
              gap="3"
              style={
                searchAllowed
                  ? undefined
                  : { opacity: 0.55, pointerEvents: "none", userSelect: "none" }
              }
              aria-hidden={!searchAllowed}
            >
            <SearchHero
              fillWidth
              mode="location"
              value={localPostalCode}
              onChange={handlePostalChange}
              onSearch={handlePostalSubmit}
              onCategorySelect={(id) => handleCategoryChange(id)}
              title={searchLabels.heroTitle}
              labels={searchLabels.hero}
              categories={heroCategories}
              loading={isLoading}
              onUseMyLocation={handleUseMyLocation}
              locationError={
                postalError
                  ? isGeocodingUnavailable
                    ? searchLabels.geocodingUnavailableRetry
                    : searchLabels.postalNotFound
                  : locationError
              }
              locationLoading={locationLoading}
            />

            <ServiceChoices selection={selection} onChange={handleCategoryChange} />
            {hasSearchCenter && <SearchWhenFilter value={when} onChange={handleWhenChange} />}

            <Flex justify="end" style={{ width: "100%" }}>
              <Button
                variant="soft"
                color="gray"
                size="2"
                onClick={() => setFiltersOpen((open) => !open)}
                aria-expanded={filtersOpen}
                aria-controls="search-filters-panel"
              >
                <Flex align="center" gap="2">
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  <span>
                    {filtersOpen
                      ? searchLabels.toggleFiltersHide
                      : searchLabels.toggleFiltersShow}
                  </span>
                  {hasActiveFilters && (
                    <Badge variant="soft" color={SEMANTIC_COLOR.primary} size="1">
                      {searchLabels.filtersActive}
                    </Badge>
                  )}
                  {filtersOpen ? (
                    <ChevronUp size={16} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} aria-hidden="true" />
                  )}
                </Flex>
              </Button>
            </Flex>

            {filtersOpen && (
              <Box id="search-filters-panel" style={{ width: "100%", minWidth: 0 }}>
                {filtersSidebar}
              </Box>
            )}
            </Flex>
          </Flex>

          {searchAllowed && showLocationPrompt && (
            <Card size="4" variant="surface" style={{ width: "100%", maxWidth: "560px", minWidth: 0 }}>
              <Flex direction="column" gap="3" align="center">
                <Text as="p" size="2" color="gray" highContrast align="center">
                  {searchLabels.locationPrompt}
                </Text>
              </Flex>
            </Card>
          )}

          {isError && !postalError && !showResultsRegion && (
            <Callout.Root color={SEMANTIC_COLOR.danger} role="alert">
              <Callout.Text>
                {searchLabels.loadError}{" "}
                {error instanceof Error && error.message
                  ? error.message
                  : searchLabels.genericError}{" "}
                {searchLabels.tryAgain},{" "}
                <UiLink href="mailto:support@welpco.com">{searchLabels.contactSupport}</UiLink>.
              </Callout.Text>
              <Box mt="3">
                <Button onClick={() => refetch()} color={SEMANTIC_COLOR.primary} size="2">
                  {searchLabels.tryAgain}
                </Button>
              </Box>
            </Callout.Root>
          )}

          <Box className={styles["results-region"]}>
            {showResultsRegion && (
              <Flex direction="column" gap="4">
                <Flex justify="between" align="center" gap="3" wrap="wrap">
                  <SearchResultsToolbar
                    total={total}
                    page={page}
                    pageSize={pageSize}
                    sort={sort}
                    onSortChange={handleSortChange}
                    showSortDistance={hasSearchCenter}
                    viewMode={viewMode}
                    onViewModeChange={(mode) => startTransition(() => setViewMode(mode))}
                    showViewToggle
                    loading={isLoading || isPending || isPageTransition}
                    labels={searchLabels.toolbar}
                  />
                </Flex>

                {showResultCards ? (
                  viewMode === "list" ? (
                  <SearchResultsList
                    items={cardItems}
                    loading={false}
                    error={
                      isError
                        ? error != null && typeof error === "object" && "message" in error
                          ? String((error as Error).message)
                          : searchLabels.resultsError
                        : undefined
                    }
                    onRetry={() => refetch()}
                    resultsHeading={searchLabels.resultsHeading}
                    emptyMessage=""
                    labels={{
                      ...searchLabels.resultsList,
                      card: searchLabels.card,
                    }}
                  />
                ) : (
                  <Grid
                    columns={{ initial: "1", sm: "2" }}
                    gap="4"
                    style={{ width: "100%" }}
                  >
                    {cardItems.map((item) => (
                      <WelperProfileCardCompact
                        key={item.welperId}
                        name={item.name}
                        title={item.title}
                        location={item.location}
                        hourlyRate={item.hourlyRate}
                        rating={item.rating}
                        reviews={item.reviews}
                        imageUrl={item.imageUrl}
                        verified={item.verified}
                        verifiedBadgePassedLabel={item.verifiedBadgePassedLabel}
                        verifiedBadgeNotPassedLabel={item.verifiedBadgeNotPassedLabel}
                        isMinor={item.isMinor}
                        minorBadgeLabel={item.minorBadgeLabel}
                        minorBadgeTooltip={item.minorBadgeTooltip}
                        weeklyAvailability={item.weeklyAvailability}
                        availabilityLabels={item.availabilityLabels}
                        availabilityLocale={item.availabilityLocale}
                        labels={searchLabels.card}
                        onView={item.onView}
                        onBook={item.onBook}
                      />
                    ))}
                  </Grid>
                )
                ) : showResultLoading ? (
                  <SearchResultsList items={[]} loading />
                ) : null}

                {(hasPrev || hasNext) && (
                  <Flex gap="2" justify="center" align="center" py="4">
                    <IconButton
                      variant="soft"
                      color="gray"
                      size="2"
                      disabled={!hasPrev || isPageTransition}
                      onClick={() => updateParams({ page: page - 1 })}
                      aria-label={searchLabels.prevPage}
                    >
                      <ChevronLeft size={18} aria-hidden="true" />
                    </IconButton>
                    <Text size="2" color="gray" highContrast>
                      {searchLabels.pageOf(page, totalPages)}
                    </Text>
                    <IconButton
                      variant="soft"
                      color="gray"
                      size="2"
                      disabled={!hasNext || isPageTransition}
                      onClick={() => updateParams({ page: page + 1 })}
                      aria-label={searchLabels.nextPage}
                    >
                      <ChevronRight size={18} aria-hidden="true" />
                    </IconButton>
                  </Flex>
                )}
              </Flex>
            )}

            {showEmpty && (
              <SearchEmptyState
                title={searchLabels.emptyTitle}
                description={searchLabels.emptyDescription}
                primaryAction={{
                  label: marketplaceLabels.searchEmpty.postJob,
                  onClick: () => router.push("/dashboard/marketplace/new"),
                }}
                secondaryAction={
                  q ||
                  validCategoryId ||
                  searchLat !== undefined ||
                  searchMinPrice !== undefined ||
                  searchMaxPrice !== undefined ||
                  searchMinRating !== undefined ||
                  postalCode?.trim()
                    ? {
                        label: searchLabels.clearSearchFilters,
                        onClick: handleClearSearchAndFilters,
                      }
                    : {
                        label: searchLabels.browseCategories,
                        onClick: handleClearSearchAndFilters,
                      }
                }
              />
            )}
          </Box>
        </Flex>
      </Container>
    </ErrorBoundary>
  );
}
