"use client";

import { serviceSelection, transformCategoriesToOptions, localizeCategoryOptions } from "@welpco/domain";
import { ServiceChoices } from "@/components/features/marketplace/service-choices";
import { rememberProfileOrigin } from "@/lib/search/profile-return";
import { serviceLocality } from "@welpco/domain";
import { useSearchArea, useRememberArea } from "@/lib/hooks/use-search-area";
import { jobFromSearch } from "@/lib/search/area";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { SearchWhenFilter } from "@/components/features/search/search-when-filter";
import { readWhenFilter, whenFilterParams, type WhenFilter } from "@/lib/search/when-filter";
import { Box } from "@welpco/ui/box";
import { Flex } from "@welpco/ui/flex";
import { Grid } from "@welpco/ui/grid";
import { Container } from "@welpco/ui/container";
import { Button } from "@welpco/ui/button";
import { IconButton } from "@welpco/ui/icon-button";
import { Text } from "@welpco/ui/text";
import { Heading } from "@welpco/ui/heading";
import { Callout } from "@welpco/ui/callout";
import { Card } from "@welpco/ui/card";
import { Badge } from "@welpco/ui/badge";
import { Separator } from "@welpco/ui/separator";
import { SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { CustomerHeader } from "@welpco/ui/platform/layout";
import {
  SearchHero,
  SearchResultsToolbar,
  SearchResultsList,
  SearchEmptyState,
  WelperProfileCardCompact,
} from "@welpco/ui/platform";
import { DiscoveryFrame, useNextDiscovery } from "../_discovery/frame";
import { SearchResultCard } from "@/components/next/screens/search/search-result-card";
import { SearchResultsSkeleton } from "@/components/next/screens/search/search-skeleton";
import { Btn, Callout as Note, EmptyState, Field, Input, LinkBtn, Page } from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { CategoryIcon } from "@/components/next/lib/category-icon";
import { SearchEditor } from "@/components/next/screens/search/search-editor";
import { ChevronLeft, ChevronRight, MapPin, X } from "lucide-react";
import {
  useSearchServices,
  useDiscoveryCategories,
} from "@/lib/hooks/use-service-discovery";
import { reverseGeocode } from "@/lib/services/geocode.service";
import { ApiClientError } from "@/lib/api/client";
import { useIsAuthenticated } from "@/stores/authStore";
import { maskCustomerWelperName } from "@/lib/display-name";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import {
  useSearchLabels,
  useWelperAvailabilityDisplayLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { localizedPath } from "@/i18n/locale-routes";
import { withNext } from "@/lib/auth/safe-next";
import {
  getSearchDestination,
  isCustomerRole,
} from "@/lib/search/search-destination";
import type { Locale } from "@/i18n/routing";
import { PublicSiteFooter } from "@/components/layout/public-site-footer";
import type { SearchResultItem } from "@/types";

/**
 * Public welper search — top-of-funnel page (adoption report item 10).
 *
 * Locale comes from `app/search/layout.tsx` (`NEXT_LOCALE` cookie / geo).
 * Marketing CTAs sync the cookie before navigating here.
 *
 * Data: unauthenticated BFF endpoints via the same hooks as dashboard search
 * (`skipAuth: true`).
 */

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
/** Default for postal forward-geocode disambiguation (BFF `countryCode`); not used as a search filter. */
const DEFAULT_SEARCH_COUNTRY_CODE =
  typeof process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE === "string" &&
  process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim() !== ""
    ? process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim()
    : "CA";

function usePublicSearch() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = useLocale() as Locale;
  const t = useTranslations("publicSearch");
  const searchLabels = useSearchLabels();
  const availabilityLabels = useWelperAvailabilityDisplayLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const isAuthenticated = useIsAuthenticated();
  const nextUi = useNextDiscovery();
  const q = searchParams.get("q") ?? undefined;
  const categoryId = searchParams.get("categoryId") ?? undefined;
  const { data: categoriesData } = useDiscoveryCategories(false);
  const selection = useMemo(() => serviceSelection(categoriesData, categoryId), [categoriesData, categoryId]);
  const scope = selection.scope;
  const latParam = searchParams.get("latitude");
  const lngParam = searchParams.get("longitude");
  const latitude =
    latParam != null && latParam !== "" ? parseFloat(latParam) : undefined;
  const longitude =
    lngParam != null && lngParam !== "" ? parseFloat(lngParam) : undefined;
  const validLat =
    typeof latitude === "number" &&
    !Number.isNaN(latitude) &&
    latitude >= -90 &&
    latitude <= 90;
  const validLng =
    typeof longitude === "number" &&
    !Number.isNaN(longitude) &&
    longitude >= -180 &&
    longitude <= 180;
  const searchLat = validLat ? latitude : undefined;
  const searchLng = validLng ? longitude : undefined;
  const areaScope = "guest";
  const knownArea = useSearchArea(areaScope);
  const postalCode = searchParams.get("postalCode") ?? (validLat && validLng ? undefined : knownArea ?? undefined);
  const parsedPage = parseInt(searchParams.get("page") ?? String(DEFAULT_PAGE), 10);
  const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : DEFAULT_PAGE;
  const sortParam = searchParams.get("sort");
  const sort = (
    sortParam === "price" ? "price" : sortParam === "distance" ? "distance" : "relevance"
  ) as "relevance" | "price" | "distance";

  const [, startTransition] = useTransition();
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  // Local state for the postal input so we don't push to the URL on every keystroke.
  const [localPostalCode, setLocalPostalCode] = useState(postalCode ?? "");
  const whenDate = searchParams.get("date");
  const whenStart = searchParams.get("startTime");
  const whenEnd = searchParams.get("endTime");
  const when = useMemo(
    () => readWhenFilter(new URLSearchParams({ date: whenDate ?? "", startTime: whenStart ?? "", endTime: whenEnd ?? "" })),
    [whenDate, whenStart, whenEnd],
  );

  const hasSearchCenter =
    (searchLat != null && searchLng != null) || !!postalCode?.trim();

  const params = useMemo(
    () => ({
      q,
      categoryId,
      countryCode: postalCode?.trim() ? DEFAULT_SEARCH_COUNTRY_CODE : undefined,
      postalCode: postalCode?.trim() || undefined,
      latitude: searchLat,
      longitude: searchLng,
      ...whenFilterParams(when),
      page,
      limit: DEFAULT_LIMIT,
      sort,
    }),
    [q, categoryId, postalCode, searchLat, searchLng, when, page, sort],
  );

  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } =
    useSearchServices(params, hasSearchCenter);

  const isGeocodingUnavailable =
    isError &&
    error &&
    typeof error === "object" &&
    (error as { statusCode?: number }).statusCode === 503 &&
    (error as { code?: string }).code === "GEOCODING_API_DISABLED";
  useRememberArea(areaScope, data && !isPlaceholderData && !isError ? postalCode : null);
  const postalError =
    isError &&
    error &&
    typeof error === "object" &&
    ((error as { statusCode?: number }).statusCode === 400 || isGeocodingUnavailable);

  const updateParams = useCallback(
    (updates: Record<string, string | number | undefined>) => {
      startTransition(() => {
        const next = new URLSearchParams(searchParams.toString());
        for (const [key, value] of Object.entries(updates)) {
          if (value === undefined || value === "") {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        }
        const qs = next.toString();
        router.push(qs ? `/search?${qs}` : "/search");
      });
    },
    [router, searchParams, startTransition],
  );

  const handleCategorySelect = useCallback(
    (id: string | undefined) => {
      updateParams({ categoryId: id, page: undefined });
    },
    [updateParams],
  );

  const handlePostalSubmit = useCallback(
    (postal: string) => {
      const trimmed = postal?.trim();
      updateParams({
        postalCode: trimmed || undefined,
        // Typed postal replaces any previous geolocation fix.
        latitude: undefined,
        longitude: undefined,
        page: undefined,
      });
    },
    [updateParams],
  );

  const handleSortChange = useCallback(
    (s: "relevance" | "price" | "distance") => {
      updateParams({ sort: s, page: undefined });
    },
    [updateParams],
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
    setLocalPostalCode(postalCode ?? "");
    updateParams({
      date: undefined,
      startTime: undefined,
      endTime: undefined,
      q: undefined,
      categoryId: undefined,
      page: undefined,
    });
  }, [postalCode, updateParams]);

  // Sync local postal input from the URL (after submit or "Use my location").
  useEffect(() => {
    setLocalPostalCode(postalCode ?? "");
  }, [postalCode]);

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
          // Public endpoint (skipAuth) — resolves a display postal code.
          const result = await reverseGeocode(lat, lng);
          updateParams({
            postalCode: result.postalCode ?? undefined,
            latitude: lat,
            longitude: lng,
            page: undefined,
          });
        } catch (err) {
          if (err instanceof ApiClientError && err.code === "GEOCODING_API_DISABLED") {
            setLocationError(searchLabels.geocodingUnavailable);
          } else {
            setLocationError(searchLabels.addressLookupFailed);
          }
          updateParams({ latitude: lat, longitude: lng, page: undefined });
        } finally {
          setLocationLoading(false);
        }
      },
      () => {
        setLocationError(searchLabels.locationDenied);
        setLocationLoading(false);
      },
      { timeout: 15000, maximumAge: 300000, enableHighAccuracy: false },
    );
  }, [updateParams, searchLabels]);

  const heroCategories = useMemo(() => {
    if (!categoriesData || !Array.isArray(categoriesData)) return [];
    return categoriesData
      .filter((c: { parentId?: string | null }) => !c.parentId)
      .slice(0, 10)
      .map((c: { id: string; name: string }) => ({
        id: c.id,
        name: c.name,
        label: categoryDisplayName(c.name),
      }));
  }, [categoriesData, categoryDisplayName]);

  const categoryOptions = useMemo(
    () => localizeCategoryOptions(transformCategoriesToOptions(categoriesData), categoryDisplayName),
    [categoriesData, categoryDisplayName],
  );
  const parentLabel = selection.parent ? categoryDisplayName(selection.parent.name) : null;
  const selectedCategoryName = selection.selected.length
    ? selection.selected.map((item) => categoryDisplayName(item.name)).join(", ")
    : parentLabel;

  const cardItems = useMemo(() => {
    if (!data?.items) return [];
    const distance = new Intl.NumberFormat(locale, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 });
    return data.items.map((item: SearchResultItem) => ({
      welperId: item.welperId,
      name: maskCustomerWelperName(item.name),
      title: categoryDisplayName(item.title),
      specialties: item.categories.map(categoryDisplayName),
      bio: item.bioSnippet?.trim(),
      reviewSnippet: item.reviewSnippet?.trim(),
      responseTimeMinutes: item.responseTimeMinutes,
      completedJobs: item.completedJobs,
      location: [serviceLocality(item), typeof item.distanceKm === "number" ? distance.format(item.distanceKm) : null]
        .filter(Boolean).join(" · "),
      hourlyRate: item.hourlyRate,
      rating: item.rating ?? 0,
      reviews: item.reviewCount ?? 0,
      imageUrl: item.profilePhotoUrl ?? undefined,
      verified: item.verified === true,
      isMinor: item.isMinor === true,
      weeklyAvailability: item.weeklyAvailability,
    }));
  }, [data, categoryDisplayName, locale]);

  const total = data?.total ?? 0;
  const pageSize = data?.limit ?? DEFAULT_LIMIT;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasNext = page < totalPages;
  const hasPrev = page > 1;
  const isPageTransition = isPlaceholderData || (isFetching && data != null && data.page !== page);
  const resultsMatchPage = !isPlaceholderData && data?.page === page;

  useEffect(() => {
    if (hasSearchCenter && data && total > 0 && page > totalPages) {
      updateParams({ page: totalPages });
    }
  }, [hasSearchCenter, data, total, page, totalPages, updateParams]);

  useEffect(() => {
    if (!hasSearchCenter || nextUi) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [page, hasSearchCenter, nextUi]);

  const showEmpty =
    hasSearchCenter &&
    !isLoading &&
    !isFetching &&
    !isError &&
    (total === 0 || (resultsMatchPage && cardItems.length === 0));
  const showResultCards =
    hasSearchCenter && !isError && resultsMatchPage && cardItems.length > 0;
  const showResultLoading =
    hasSearchCenter && !isError && (isLoading || isPageTransition);
  const showResultsRegion =
    hasSearchCenter &&
    !isError &&
    !showEmpty &&
    (showResultCards || showResultLoading || total > 0);
  const destination = jobFromSearch(q || selectedCategoryName || undefined, postalCode);
  const postJobHref = isAuthenticated ? destination : withNext(localizedPath("/register", locale), destination);
  const showLocationPrompt = !hasSearchCenter;

  const openProfile = useCallback(
    (welperId: string) => {
      rememberProfileOrigin(welperId, postalCode);
      router.push(`/welper/${encodeURIComponent(welperId)}${scope ? "?services=" + encodeURIComponent(scope) : ""}`);
    },
    [router, postalCode, scope],
  );

  return {
    router, locale, t, searchLabels, availabilityLabels, isAuthenticated, postJobHref,
    localPostalCode, setLocalPostalCode, handlePostalSubmit, handleCategorySelect,
    handleUseMyLocation, heroCategories, isLoading, locationLoading, locationError,
    postalError, isGeocodingUnavailable, selectedCategoryName, showLocationPrompt,
    hasSearchCenter, when, handleWhenChange, isError, showResultsRegion, error,
    refetch, total, page, pageSize, sort, handleSortChange, isPageTransition,
    showResultCards, cardItems, openProfile, showResultLoading, hasPrev, hasNext,
    updateParams, totalPages, showEmpty, handleResetFilters,
    postalCode, categoryId, selection, categoryOptions, parentLabel,
  };
}

function SearchPageContent() {
  const {
    selection,
    router, locale, t, searchLabels, availabilityLabels, isAuthenticated, postJobHref,
    localPostalCode, setLocalPostalCode, handlePostalSubmit, handleCategorySelect,
    handleUseMyLocation, heroCategories, isLoading, locationLoading, locationError,
    postalError, isGeocodingUnavailable, selectedCategoryName, showLocationPrompt,
    hasSearchCenter, when, handleWhenChange, isError, showResultsRegion, error,
    refetch, total, page, pageSize, sort, handleSortChange, isPageTransition,
    showResultCards, cardItems, openProfile, showResultLoading, hasPrev, hasNext,
    updateParams, totalPages, showEmpty, handleResetFilters,
  } = usePublicSearch();

  return (
    <>
      {/* Hero band — soft full-width grass tint that bridges the marketing
          surface into the platform (adoption report: soften the seam).
          Tokens only: `grass-2` is a whisper of brand in light mode and stays
          appropriately subdued in dark via the Radix scale. Content remains
          constrained to the standard Container; the results section below
          stays neutral. */}
      <Box
        py={{ initial: "6", sm: "8" }}
        style={{ backgroundColor: "var(--grass-2)" }}
      >
        <Container size="3" px={{ initial: "4", sm: "6" }}>
          <Flex direction="column" gap="6" style={{ width: "100%", minWidth: 0 }}>
            <Box>
              <Flex justify="between" align="start" gap="3" wrap="wrap">
                <Box>
                  <Heading as="h1" size="7" mb="2">
                    {t("pageTitle")}
                  </Heading>
                  <Text as="p" size="2" color="gray" highContrast>
                    {t("pageSubtitle")}
                  </Text>
                </Box>
              </Flex>
            </Box>

            {!isAuthenticated && (
              <Callout.Root
                color={SEMANTIC_COLOR.primary}
                variant="surface"
                role="note"
              >
                <Flex
                  align={{ initial: "start", sm: "center" }}
                  justify="between"
                  gap="3"
                  wrap="wrap"
                >
                  <Callout.Text>
                    {t("createAccountCallout")}
                  </Callout.Text>
                  <Button asChild size="2" color={SEMANTIC_COLOR.primary}>
                    <Link href={localizedPath("/register", locale)}>
                      {t("createAccountCta")}
                    </Link>
                  </Button>
                </Flex>
              </Callout.Root>
            )}

            <Flex direction="column" gap="3" style={{ width: "100%", minWidth: 0 }}>
              <SearchHero
                fillWidth
                mode="location"
                value={localPostalCode}
                onChange={setLocalPostalCode}
                onSearch={handlePostalSubmit}
                onCategorySelect={(id) => handleCategorySelect(id)}
                title={searchLabels.heroTitle}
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
                labels={searchLabels.hero}
              />
              <ServiceChoices selection={selection} onChange={handleCategorySelect} />

              {selectedCategoryName && (
                <Flex align="center" gap="2">
                  <Badge variant="soft" color={SEMANTIC_COLOR.primary} size="2">
                    {selectedCategoryName}
                  </Badge>
                  <IconButton
                    variant="ghost"
                    color="gray"
                    size="1"
                    onClick={() => handleCategorySelect(undefined)}
                    aria-label={t("clearCategoryAria", {
                      category: selectedCategoryName,
                    })}
                  >
                    <X size={14} aria-hidden="true" />
                  </IconButton>
                </Flex>
              )}
            </Flex>
          </Flex>
        </Container>
      </Box>

      {/* Results section — intentionally neutral below the band. */}
      <Box py={{ initial: "5", sm: "7" }}>
        <Container size="3" px={{ initial: "4", sm: "6" }}>
          <Flex direction="column" gap="6" style={{ width: "100%", minWidth: 0 }}>
            {showLocationPrompt && (
              <Card
                size="4"
                variant="surface"
                style={{ width: "100%", maxWidth: "560px", minWidth: 0 }}
              >
                <Flex direction="column" gap="3" align="center">
                  <Text as="p" size="2" color="gray" highContrast align="center">
                    {searchLabels.locationPrompt}
                  </Text>
                </Flex>
              </Card>
            )}

            {hasSearchCenter && <SearchWhenFilter value={when} onChange={handleWhenChange} />}

            {isError && !postalError && !showResultsRegion && (
              <Callout.Root color={SEMANTIC_COLOR.danger} role="alert">
                <Callout.Text>
                  {searchLabels.loadError}{" "}
                  {error instanceof Error && error.message
                    ? error.message
                    : searchLabels.genericError}
                </Callout.Text>
                <Box mt="3">
                  <Button onClick={() => refetch()} color={SEMANTIC_COLOR.primary} size="2">
                    {searchLabels.tryAgain}
                  </Button>
                </Box>
              </Callout.Root>
            )}

            {showResultsRegion && (
              <Flex direction="column" gap="4">
                <SearchResultsToolbar
                  total={total}
                  page={page}
                  pageSize={pageSize}
                  sort={sort}
                  onSortChange={handleSortChange}
                  showSortDistance={hasSearchCenter}
                  showViewToggle={false}
                  loading={isLoading || isPageTransition}
                  labels={searchLabels.toolbar}
                />

                {showResultCards ? (
                  <Grid columns={{ initial: "1", sm: "2" }} gap="4" style={{ width: "100%" }}>
                    {cardItems.map((item) => (
                      <WelperProfileCardCompact
                        key={item.welperId}
                        name={item.name}
                        title={item.title}
                        location={serviceLocality(item)}
                        hourlyRate={item.hourlyRate}
                        rating={item.rating}
                        reviews={item.reviews}
                        imageUrl={item.imageUrl}
                        verified={item.verified}
                        verifiedBadgePassedLabel={searchLabels.card.verifiedBadgePassed}
                        verifiedBadgeNotPassedLabel={searchLabels.card.verifiedBadgeNotPassed}
                        isMinor={item.isMinor}
                        weeklyAvailability={item.weeklyAvailability}
                        availabilityLabels={availabilityLabels}
                        availabilityLocale={locale}
                        onView={() => openProfile(item.welperId)}
                        onBook={() => openProfile(item.welperId)}
                        labels={{
                          noReviewsYet: searchLabels.card.noReviewsYet,
                          ratedAria: searchLabels.card.ratedAria,
                          view: searchLabels.card.view,
                          book: searchLabels.card.book,
                        }}
                      />
                    ))}
                  </Grid>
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
                  label: t("postJob"),
                  onClick: () => router.push(postJobHref),
                }}
                secondaryAction={{
                  label: searchLabels.clearSearchFilters,
                  onClick: handleResetFilters,
                }}
              />
            )}
          </Flex>
        </Container>
      </Box>
    </>
  );
}

export default function PublicSearchPageClient() {
  const t = useTranslations("publicSearch");
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const isAuthenticated = status === "authenticated";
  const nextUi = useNextDiscovery();
  const returnTo = useMemo(() => {
    const qs = searchParams.toString();
    return qs ? `/search?${qs}` : "/search";
  }, [searchParams]);
  const dashboardSearchHref = getSearchDestination(
    returnTo,
    session?.user?.role,
  );
  const shouldRedirect =
    isAuthenticated && isCustomerRole(session?.user?.role);

  useEffect(() => {
    if (shouldRedirect) {
      router.replace(dashboardSearchHref);
    }
  }, [dashboardSearchHref, router, shouldRedirect]);

  if (status === "loading" || shouldRedirect) {
    return <Flex minHeight="100vh" aria-busy="true" />;
  }

  if (nextUi) {
    return (
      <DiscoveryFrame signedIn={isAuthenticated} returnTo={returnTo}>
        <NextPublicSearch />
      </DiscoveryFrame>
    );
  }

  return (
    <Flex direction="column" minHeight="100vh">
      <CustomerHeader
        signedIn={isAuthenticated}
        signedOutReturnTo={returnTo}
        signedOutLabels={{
          signIn: t("signIn"),
          signUp: t("signUp"),
        }}
      />

      {/* SearchPageContent owns its own Containers so the hero band can
          run full-width while content stays constrained. */}
      <Box flexGrow="1">
        <SearchPageContent />
      </Box>

      <Separator size="4" />
      <PublicSiteFooter />
    </Flex>
  );
}

function NextPublicSearch() {
  const search = usePublicSearch();
  const {
    t,
    searchLabels: labels,
    heroCategories,
    selectedCategoryName,
    isLoading,
    isPageTransition,
    showResultCards,
    showResultLoading,
    showResultsRegion,
    hasSearchCenter,
    total,
    page,
    pageSize,
  } = search;
  const ui = useTranslations("next.search");
  const heading = useRef<HTMLHeadingElement>(null);
  const locationError = search.postalError
    ? search.isGeocodingUnavailable
      ? labels.geocodingUnavailableRetry
      : labels.postalNotFound
    : search.locationError;
  const title = showResultLoading
    ? ui("searchingTitle")
    : !hasSearchCenter || search.isError
      ? t("pageTitle")
      : search.postalCode
        ? ui("resultsNearPostal", { count: total, postal: search.postalCode.replaceAll(" ", "\u00a0") })
        : ui("resultsNearYou", { count: total });

  const submitted = useRef(false);
  useEffect(() => {
    if (hasSearchCenter && submitted.current) {
      submitted.current = false;
      focusResults();
    }
  }, [hasSearchCenter]);

  // The initial focus can happen before the result cards give the page room to scroll.
  useEffect(() => {
    if (showResultCards && heading.current === document.activeElement) {
      heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [showResultCards]);

  function focusResults() {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }

  return (
    <Page className="nx-public-search">
      {search.showLocationPrompt && <h1 className="nx-search-welcome">{ui("startTitle")}</h1>}
      <SearchEditor compact={hasSearchCenter && !locationError} postal={search.postalCode} category={selectedCategoryName}>
        <form
          className="nx-card nx-search-form"
          aria-label={ui("formAria")}
          onSubmit={(event) => {
            event.preventDefault();
            search.handlePostalSubmit(search.localPostalCode);
            if (hasSearchCenter) focusResults();
            else submitted.current = true;
          }}
        >
          <div className="nx-form-line">
            <Field label={labels.hero.postalAria} flex="1 1 160px">
              {({ id }) => (
                <Input
                  id={id}
                  value={search.localPostalCode}
                  placeholder={ui("postalPlaceholder")}
                  onChange={(event) => search.setLocalPostalCode(event.target.value)}
                  disabled={isLoading}
                  aria-invalid={!!locationError}
                  aria-describedby={locationError ? "postal-error" : undefined}
                />
              )}
            </Field>
            <Btn variant="secondary" onClick={search.handleUseMyLocation} disabled={search.locationLoading}>
              <MapPin size={16} aria-hidden />
              <span className="nx-search-locate-text">
                {search.locationLoading ? labels.hero.detecting : labels.hero.useMyLocation}
              </span>
            </Btn>
            {!search.showLocationPrompt && <Field label={labels.filters.serviceCategory} flex="1 1 170px">
              {({ id }) => (
                <Select
                  id={id}
                  key={search.selection.selected.length > 1 ? search.categoryId : search.categoryOptions.length}
                  value={search.categoryId ?? ""}
                  onChange={(id) => search.handleCategorySelect(id || undefined)}
                >
                  <option value="">{labels.filters.anyCategory}</option>
                  {selectedCategoryName && search.selection.selected.length > 1 && (
                    <option value={search.categoryId}>{selectedCategoryName}</option>
                  )}
                  {search.categoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>}
            <Btn type="submit" disabled={isLoading || !search.localPostalCode.trim()}>
              {isLoading ? labels.hero.searching : labels.hero.search}
            </Btn>
          </div>
          {locationError && (
            <span role="alert" className="nx-error" id="postal-error">
              {locationError}
            </span>
          )}
        </form>
      </SearchEditor>
      <ServiceChoices selection={search.selection} onChange={search.handleCategorySelect} />
      <div className={search.showLocationPrompt ? "nx-search-pending" : "nx-search-head"}>
        <div className="nx-search-head-text">
          <h1 hidden={search.showLocationPrompt} className="nx-search-h1" ref={heading} tabIndex={-1} aria-live="polite">
            {title}
          </h1>
          {showResultCards && total > pageSize && (
            <span className="nx-muted">
              {labels.toolbar.showingRange(
                (page - 1) * pageSize + 1,
                Math.min(page * pageSize, total),
                total,
              )}
            </span>
          )}
        </div>
        {selectedCategoryName && hasSearchCenter && (
          <button
            type="button"
            className="nx-chip"
            onClick={() => search.handleCategorySelect(undefined)}
            aria-label={t("clearCategoryAria", { category: selectedCategoryName })}
          >
            {ui("clearService")}
            <X size={16} aria-hidden />
          </button>
        )}
        {showResultsRegion && (
          <Select
            className="nx-search-sort"
            aria-label={labels.toolbar.sortAria}
            value={search.sort}
            disabled={isLoading || isPageTransition}
            onChange={(value) => search.handleSortChange(value as typeof search.sort)}
          >
            <option value="relevance">{ui("sortOption", { label: labels.toolbar.sortRelevance })}</option>
            <option value="distance">{ui("sortOption", { label: labels.toolbar.sortDistance })}</option>
            <option value="price">{ui("sortOption", { label: labels.toolbar.sortPrice })}</option>
          </Select>
        )}
      </div>
      {search.showLocationPrompt && (
        <section className="nx-col nx-gap-4">
          <h2 className="nx-h2">{labels.hero.browseByCategory}</h2>
          <div role="group" aria-label={labels.hero.browseByCategory} className="nx-search-browse">
            {heroCategories.map((c) => (
              <button
                type="button"
                className="nx-card"
                key={c.id}
                aria-pressed={search.selection.parent?.id === c.id}
                onClick={() => search.handleCategorySelect(search.selection.parent?.id === c.id ? undefined : c.id)}
              >
                <span className="nx-search-symbol" aria-hidden><CategoryIcon name={c.name} size={30} /></span>
                {c.label}
              </button>
            ))}
          </div>
        </section>
      )}
      {hasSearchCenter && (
        <details className="nx-card nx-public-when" open={search.when.date ? true : undefined}>
          <summary>{ui("whenFilter")}</summary>
          <SearchWhenFilter value={search.when} onChange={search.handleWhenChange} />
        </details>
      )}
      {search.isError && !search.postalError && (
        <Note role="alert" tone="red" action={<Btn onClick={() => search.refetch()}>{labels.tryAgain}</Btn>}>
          {labels.loadError} {(search.error instanceof Error && search.error.message) || labels.genericError}
        </Note>
      )}
      {showResultLoading && <SearchResultsSkeleton label={labels.toolbar.loading} />}
      {showResultCards && (
        <ul className="nx-search-results" aria-label={labels.resultsHeading}>
          {search.cardItems.map((item) => (
            <li key={item.welperId}>
              <SearchResultCard
                item={item}
                availabilityLabels={search.availabilityLabels}
                onView={search.openProfile}
              />
            </li>
          ))}
        </ul>
      )}
      {showResultsRegion && (search.hasPrev || search.hasNext) && (
        <div className="nx-pager">
          <Btn
            variant="secondary"
            disabled={!search.hasPrev || isPageTransition}
            aria-label={labels.prevPage}
            onClick={() => {
              search.updateParams({ page: page - 1 });
              focusResults();
            }}
          >
            <ChevronLeft aria-hidden />
          </Btn>
          <span>{labels.pageOf(page, search.totalPages)}</span>
          <Btn
            variant="secondary"
            disabled={!search.hasNext || isPageTransition}
            aria-label={labels.nextPage}
            onClick={() => {
              search.updateParams({ page: page + 1 });
              focusResults();
            }}
          >
            <ChevronRight aria-hidden />
          </Btn>
        </div>
      )}
      {search.showEmpty && (
        <EmptyState
          title={labels.emptyTitle}
          action={
            <div className="nx-row nx-gap-2">
              <Btn onClick={() => search.router.push(search.postJobHref)}>{t("postJob")}</Btn>
              <Btn variant="secondary" onClick={search.selection.selected.length
                ? () => search.handleCategorySelect(search.selection.parent?.id)
                : search.handleResetFilters}>
                {search.selection.selected.length > 0 && search.parentLabel
                  ? ui("allInCategory", { category: search.parentLabel })
                  : labels.clearSearchFilters}
              </Btn>
            </div>
          }
        >
          {labels.emptyDescription}
        </EmptyState>
      )}
      {hasSearchCenter && !search.isAuthenticated && (
        <Note
          tone="green"
          action={<LinkBtn href={localizedPath("/register", search.locale)}>{t("createAccountCta")}</LinkBtn>}
        >
          {t("createAccountCallout")}
        </Note>
      )}
    </Page>
  );
}
