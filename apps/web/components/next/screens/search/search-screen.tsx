"use client";

import { serviceSelection, matchingOfferings } from "@welpco/domain";
import { ServiceChoices } from "@/components/features/marketplace/service-choices";
import { serviceLocality } from "@welpco/domain";
import { useSearchArea, useRememberArea } from "@/lib/hooks/use-search-area";
import { jobFromSearch, normalizePostalCode } from "@/lib/search/area";
import { useCustomerProfile } from "@/lib/hooks/use-profile";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { MapPin, SearchX, SlidersHorizontal, X } from "lucide-react";
import {
  SEARCH_PRICE_MAX,
  SEARCH_PRICE_MIN,
  SEARCH_PRICE_STEP,
  type SearchFiltersSidebarState,
  type SearchPriceRange,
  type WelperProfileDialogOffering,
  type WelperProfileDialogProfile,
} from "@welpco/ui/platform";
import { ErrorBoundary } from "@/components/error-boundary";
import {
  Btn,
  Callout,
  Card,
  EmptyState,
  Field,
  FormLine,
  Input,
  LinkBtn,
  Page,
  Pager,
  Switch,
} from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { RangeSlider } from "@/components/next/ui/range-slider";
import { ApiClientError } from "@/lib/api/client";
import { verificationHref } from "@/lib/auth/verification-href";
import { maskCustomerWelperName, publicWelperDisplayName } from "@/lib/display-name";
import { useBookingGate } from "@/components/next/lib/use-booking-gate";
import {
  useDiscoveryCategories,
  usePublicWelperProfile,
  useSearchServices,
} from "@/lib/hooks/use-service-discovery";
import { rememberProfileOrigin } from "@/lib/search/profile-return";
import { SearchEditor } from "./search-editor";
import { CategoryIcon } from "@/components/next/lib/category-icon";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import {
  useMarketplaceLabels,
  useSearchLabels,
  useWelperAvailabilityDisplayLabels,
} from "@/lib/i18n/use-dashboard-labels";
import {
  readWhenFilter,
  todayIso,
  whenFilterError,
  whenFilterParams,
  type WhenFilter,
} from "@/lib/search/when-filter";
import { reverseGeocode } from "@/lib/services/geocode.service";
import {
  localizeCategoryOptionLabel,
  localizeCategoryOptions,
  transformCategoriesToOptions,
  validateCategoryId,
} from "@/lib/utils/category-utils";
import { localizeWelperDialogProfile } from "@/lib/utils/localize-welper-dialog-profile";
import type { SearchResultItem } from "@/types";
import { SearchResultCard, type SearchResultCardItem } from "./search-result-card";
import { SearchResultsSkeleton } from "./search-skeleton";
import "./search.css";

const WelperPreviewDialog = dynamic(
  () => import("./welper-preview-dialog").then((m) => ({ default: m.WelperPreviewDialog })),
  { ssr: false },
);

const ServiceSelectDialog = dynamic(
  () => import("./service-select-dialog").then((m) => ({ default: m.ServiceSelectDialog })),
  { ssr: false },
);

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const KEYWORD_DEBOUNCE_MS = 400;
const FILTERS_PANEL_ID = "nx-search-filters-panel";
const WHEN_HINT_ID = "nx-search-when-hint";
const POSTAL_ERROR_ID = "nx-search-postal-error";
const ANY = "";
/** Default for postal forward-geocode disambiguation (BFF `countryCode`); not used as a search filter. */
const DEFAULT_SEARCH_COUNTRY_CODE =
  typeof process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE === "string" &&
  process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim() !== ""
    ? process.env.NEXT_PUBLIC_DEFAULT_COUNTRY_CODE.trim()
    : "CA";

type SortValue = "relevance" | "price" | "distance";
type RatingValue = SearchFiltersSidebarState["rating"];
const RATING_OPTIONS: RatingValue[] = ["any", "4", "4.5", "5"];

type FilterKey = "keyword" | "when" | "price" | "rating" | "verified";

/** URL params owned by the filters panel; "Clear all" drops exactly these. */
const NO_FILTERS = {
  q: undefined,
  date: undefined,
  startTime: undefined,
  endTime: undefined,
  minPrice: undefined,
  maxPrice: undefined,
  minRating: undefined,
  verifiedOnly: undefined,
  page: undefined,
} as const;

/** Parts of a `YYYY-MM-DD` / `HH:mm` pair as a local Date, for display only. */
function localDate(date: string, time = "00:00"): Date {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return new Date(year, month - 1, day, hours, minutes);
}

type PublicProfileData = {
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
  weeklyAvailability?: { days: boolean[]; adHocOnly: boolean };
  verified?: boolean;
  isMinor?: boolean;
  averageRating?: number | null;
  reviewCount?: number;
  completedBookingsCount?: number;
  responseTimeMinutes?: number | null;
};

function toDialogProfile(data: PublicProfileData | null, scope?: string): WelperProfileDialogProfile | null {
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

function errorStatus(error: unknown): { statusCode?: number; code?: string } {
  return error && typeof error === "object" ? (error as { statusCode?: number; code?: string }) : {};
}

const subscribeNever = () => () => {};

export function SearchScreen() {
  const router = useRouter();
  const { data: session } = useSession();
  const bookingGate = useBookingGate();
  const searchAllowed = session?.user?.emailVerified === true;
  const sessionEmail = session?.user?.email ?? undefined;
  const t = useTranslations("next.search");
  const tCommon = useTranslations("next.shell.common");
  const tWhen = useTranslations("dashboard.search.when");
  const marketplaceLabels = useMarketplaceLabels();
  const searchLabels = useSearchLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const availabilityLabels = useWelperAvailabilityDisplayLabels();
  const locale = useLocale();
  const searchParams = useSearchParams();

  /* ----- URL state (same query-param contract as the classic screen) ----- */
  const q = searchParams.get("q") ?? undefined;
  const categoryId = searchParams.get("categoryId") ?? undefined;
  const { data: categoriesData } = useDiscoveryCategories(false);
  const selection = useMemo(() => serviceSelection(categoriesData, categoryId), [categoriesData, categoryId]);
  const scope = selection.scope;
  const latParam = searchParams.get("latitude");
  const lngParam = searchParams.get("longitude");
  const latitude = latParam != null && latParam !== "" ? parseFloat(latParam) : undefined;
  const longitude = lngParam != null && lngParam !== "" ? parseFloat(lngParam) : undefined;
  const validLat =
    typeof latitude === "number" && !Number.isNaN(latitude) && latitude >= -90 && latitude <= 90;
  const validLng =
    typeof longitude === "number" && !Number.isNaN(longitude) && longitude >= -180 && longitude <= 180;
  const searchLat = validLat ? latitude : undefined;
  const searchLng = validLng ? longitude : undefined;
  const areaScope = session?.user?.id;
  const { data: customer } = useCustomerProfile(areaScope ?? "", !!areaScope && searchAllowed);
  const knownArea = useSearchArea(areaScope) ?? normalizePostalCode(customer?.address?.zipPostalCode);
  const postalCode = searchParams.get("postalCode") ?? (validLat && validLng ? undefined : knownArea ?? undefined);
  const minPriceParam = searchParams.get("minPrice");
  const maxPriceParam = searchParams.get("maxPrice");
  const minRatingParam = searchParams.get("minRating");
  const minPrice = minPriceParam != null && minPriceParam !== "" ? parseInt(minPriceParam, 10) : undefined;
  const maxPrice = maxPriceParam != null && maxPriceParam !== "" ? parseInt(maxPriceParam, 10) : undefined;
  const minRating = minRatingParam != null && minRatingParam !== "" ? parseFloat(minRatingParam) : undefined;
  const searchMinPrice =
    typeof minPrice === "number" && !Number.isNaN(minPrice) && minPrice >= 0 ? minPrice : undefined;
  const searchMaxPrice =
    typeof maxPrice === "number" && !Number.isNaN(maxPrice) && maxPrice >= 0 ? maxPrice : undefined;
  const searchMinRating =
    typeof minRating === "number" && !Number.isNaN(minRating) && minRating >= 0 && minRating <= 5
      ? minRating
      : undefined;
  const verifiedOnly = searchParams.get("verifiedOnly") === "true";
  const whenDate = searchParams.get("date");
  const whenStart = searchParams.get("startTime");
  const whenEnd = searchParams.get("endTime");
  const when = useMemo(
    () =>
      readWhenFilter(
        new URLSearchParams({ date: whenDate ?? "", startTime: whenStart ?? "", endTime: whenEnd ?? "" }),
      ),
    [whenDate, whenStart, whenEnd],
  );
  const parsedPage = parseInt(searchParams.get("page") ?? String(DEFAULT_PAGE), 10);
  const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : DEFAULT_PAGE;
  const sortParam = searchParams.get("sort");
  const sort: SortValue =
    sortParam === "price" ? "price" : sortParam === "distance" ? "distance" : "relevance";

  /* ----- local UI state ----- */
  const [isPending, startTransition] = useTransition();
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);

  // Typed values stay local until submitted (postal) or debounced (keyword), so
  // the URL does not change on every keystroke. They follow the URL when it changes.
  const [localPostalCode, setLocalPostalCode] = useState(postalCode ?? "");
  const [syncedPostalCode, setSyncedPostalCode] = useState(postalCode);
  if (syncedPostalCode !== postalCode) {
    setSyncedPostalCode(postalCode);
    setLocalPostalCode(postalCode ?? "");
  }
  const [localKeyword, setLocalKeyword] = useState(q ?? "");
  const [syncedKeyword, setSyncedKeyword] = useState(q);
  if (syncedKeyword !== q) {
    setSyncedKeyword(q);
    setLocalKeyword(q ?? "");
  }

  const priceRangeFromUrl = useMemo((): SearchPriceRange => {
    const clamp = (amount: number) => Math.min(SEARCH_PRICE_MAX, Math.max(SEARCH_PRICE_MIN, amount));
    const min = searchMinPrice != null ? clamp(searchMinPrice) : SEARCH_PRICE_MIN;
    const max = searchMaxPrice != null ? clamp(searchMaxPrice) : SEARCH_PRICE_MAX;
    return min <= max ? [min, max] : [max, min];
  }, [searchMinPrice, searchMaxPrice]);
  const [urlPriceMin, urlPriceMax] = priceRangeFromUrl;
  // The slider tracks the drag locally and commits on release.
  const [localPrice, setLocalPrice] = useState<SearchPriceRange>(priceRangeFromUrl);
  const [syncedPrice, setSyncedPrice] = useState<SearchPriceRange>(priceRangeFromUrl);
  if (syncedPrice[0] !== urlPriceMin || syncedPrice[1] !== urlPriceMax) {
    setSyncedPrice(priceRangeFromUrl);
    setLocalPrice(priceRangeFromUrl);
  }

  const ratingFromUrl: RatingValue =
    searchMinRating === 4 ? "4" : searchMinRating === 4.5 ? "4.5" : searchMinRating === 5 ? "5" : "any";

  const hasSearchCenter = (searchLat != null && searchLng != null) || !!postalCode?.trim();

  /* ----- dialogs ----- */
  const [profileDialogWelperId, setProfileDialogWelperId] = useState<string | null>(null);
  const { data: profileDialogData, isLoading: profileDialogLoading } = usePublicWelperProfile(
    profileDialogWelperId ?? undefined,
    !!profileDialogWelperId,
  );
  const profileDialogProfile = useMemo(
    () => localizeWelperDialogProfile(toDialogProfile(profileDialogData ?? null, scope), categoryDisplayName),
    [profileDialogData, categoryDisplayName, scope],
  );

  const [serviceSelectionWelperId, setServiceSelectionWelperId] = useState<string | null>(null);
  const { data: serviceSelectionProfileData, isLoading: serviceSelectionProfileLoading } =
    usePublicWelperProfile(serviceSelectionWelperId ?? undefined, !!serviceSelectionWelperId);
  const serviceSelectionProfile = useMemo(
    () =>
      localizeWelperDialogProfile(toDialogProfile(serviceSelectionProfileData ?? null, scope), categoryDisplayName),
    [serviceSelectionProfileData, categoryDisplayName, scope],
  );

  /* ----- data ----- */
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
    [
      q,
      categoryId,
      postalCode,
      searchLat,
      searchLng,
      searchMinPrice,
      searchMaxPrice,
      searchMinRating,
      verifiedOnly,
      when,
      page,
      sort,
    ],
  );

  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useSearchServices(
    params,
    hasSearchCenter && searchAllowed,
  );

  const { statusCode: errorStatusCode, code: errorCode } = errorStatus(error);
  const isGeocodingUnavailable =
    isError && errorStatusCode === 503 && errorCode === "GEOCODING_API_DISABLED";
  useRememberArea(areaScope, data && !isPlaceholderData && !isError ? postalCode : null);
  const postalError = isError && (errorStatusCode === 400 || isGeocodingUnavailable);

  /* ----- URL updates ----- */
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
    [router, searchParams, startTransition],
  );

  const handleCategoryChange = useCallback(
    (id: string | undefined) => updateParams({ categoryId: id, page: undefined }),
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

  const handleClearAll = useCallback(() => {
    setLocalPostalCode(postalCode ?? "");
    setLocalKeyword("");
    updateParams({
      date: undefined,
      startTime: undefined,
      endTime: undefined,
      q: undefined,
      categoryId: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      minRating: undefined,
      verifiedOnly: undefined,
      page: undefined,
    });
  }, [postalCode, updateParams]);

  // A removed chip takes focus with it, so hand focus back to the Filters button.
  const handleRemoveFilter = useCallback(
    (key: FilterKey) => {
      filtersButtonRef.current?.focus();
      if (key === "keyword") {
        setLocalKeyword("");
        updateParams({ q: undefined, page: undefined });
      } else if (key === "when") {
        updateParams({ date: undefined, startTime: undefined, endTime: undefined, page: undefined });
      } else if (key === "price") {
        updateParams({ minPrice: undefined, maxPrice: undefined, page: undefined });
      } else if (key === "rating") {
        updateParams({ minRating: undefined, page: undefined });
      } else {
        updateParams({ verifiedOnly: undefined, page: undefined });
      }
    },
    [updateParams],
  );

  const handleClearFilters = useCallback(() => {
    filtersButtonRef.current?.focus();
    setLocalKeyword("");
    updateParams(NO_FILTERS);
  }, [updateParams]);

  const handlePriceCommit = useCallback(
    ([min, max]: SearchPriceRange) => {
      updateParams({
        minPrice: min > SEARCH_PRICE_MIN ? min : undefined,
        // The top of the scale means "and up", so it drops the ceiling entirely.
        maxPrice: max < SEARCH_PRICE_MAX ? max : undefined,
        page: undefined,
      });
    },
    [updateParams],
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      updateParams({
        postalCode: localPostalCode.trim() || undefined,
        latitude: undefined,
        longitude: undefined,
        q: localKeyword.trim() || undefined,
        page: undefined,
      });
    },
    [localKeyword, localPostalCode, updateParams],
  );

  // Keyword applies on its own after a short pause, as on the classic screen.
  useEffect(() => {
    const trimmed = localKeyword.trim();
    if (trimmed === (q?.trim() ?? "")) return;
    const timer = setTimeout(() => {
      updateParams({ q: trimmed || undefined, page: undefined });
    }, KEYWORD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [localKeyword, q, updateParams]);

  /* ----- categories ----- */
  const categoryOptions = useMemo(
    () => localizeCategoryOptions(transformCategoriesToOptions(categoriesData), categoryDisplayName),
    [categoriesData, categoryDisplayName],
  );
  const validCategoryId = useMemo(
    () => validateCategoryId(categoryId, categoryOptions),
    [categoryId, categoryOptions],
  );

  // Drop a category id that is not in the list.
  useEffect(() => {
    if (categoryId && validCategoryId !== categoryId) {
      updateParams({ categoryId: undefined });
    }
  }, [categoryId, validCategoryId, updateParams]);

  const {
    geolocationUnsupported,
    geocodingUnavailable,
    addressLookupFailed,
    locationDenied,
  } = searchLabels;
  const handleUseMyLocation = useCallback(() => {
    if (!navigator?.geolocation) {
      setLocationError(geolocationUnsupported);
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
          updateParams({
            postalCode: result.postalCode ?? undefined,
            latitude: lat,
            longitude: lng,
            page: undefined,
          });
        } catch (err) {
          setLocationError(
            err instanceof ApiClientError && err.code === "GEOCODING_API_DISABLED"
              ? geocodingUnavailable
              : addressLookupFailed,
          );
          updateParams({ latitude: lat, longitude: lng, page: undefined });
        } finally {
          setLocationLoading(false);
        }
      },
      () => {
        setLocationError(locationDenied);
        setLocationLoading(false);
      },
      { timeout: 15000, maximumAge: 300000, enableHighAccuracy: false },
    );
  }, [updateParams, geolocationUnsupported, geocodingUnavailable, addressLookupFailed, locationDenied]);

  const openProfileDialog = useCallback((welperId: string) => {
    setProfileDialogWelperId(welperId);
  }, []);
  const openServiceSelection = useCallback((welperId: string) => {
    setProfileDialogWelperId(null);
    setServiceSelectionWelperId(welperId);
  }, []);
  const bookService = (welperId: string, offering: WelperProfileDialogOffering, typeId?: string) => {
    setProfileDialogWelperId(null);
    setServiceSelectionWelperId(null);
    const next = new URLSearchParams({ welperId, offeringId: offering.id });
    const ref = rememberProfileOrigin(welperId, postalCode);
    if (ref) next.set("searchRef", ref);
    const selectedType = typeId ?? (offering.subcategories?.length === 1 ? offering.subcategories[0]?.id : undefined);
    if (selectedType) next.set("typeId", selectedType);
    bookingGate.requestBookingNavigation("/dashboard/booking/new?" + next);
  };

  const quickCategories = useMemo(() => {
    if (!categoriesData || !Array.isArray(categoriesData)) return [];
    return categoriesData
      .filter((c: { parentId?: string | null }) => !c.parentId)
      .slice(0, 10)
      .map((c: { id: string; name: string }) => ({ id: c.id, name: c.name, label: categoryDisplayName(c.name) }));
  }, [categoriesData, categoryDisplayName]);

  const localizeSearchCategory = useCallback(
    (englishName: string) => localizeCategoryOptionLabel(categoryDisplayName, englishName),
    [categoryDisplayName],
  );

  const resultItems = data?.items;
  const cardItems = useMemo((): SearchResultCardItem[] => {
    if (!resultItems) return [];
    const distance = new Intl.NumberFormat(locale, {
      style: "unit",
      unit: "kilometer",
      maximumFractionDigits: 1,
    });
    // "Montreal, QC" when the Welper named a city, else the region the API sends.
    return resultItems.map((item: SearchResultItem) => ({
      welperId: item.welperId,
      name: maskCustomerWelperName(item.name),
      title: localizeSearchCategory(item.title),
      location: [serviceLocality(item), typeof item.distanceKm === "number" ? distance.format(item.distanceKm) : null]
        .filter(Boolean).join(" · "),
      bio: item.bioSnippet?.trim() || null,
      completedJobs: item.completedJobs ?? 0,
      responseTimeMinutes: item.responseTimeMinutes ?? null,
      reviewSnippet: item.reviewSnippet?.trim() || null,
      hourlyRate: item.hourlyRate,
      rating: item.rating ?? 0,
      reviews: item.reviewCount ?? 0,
      specialties: item.categories.map(localizeSearchCategory),
      imageUrl: item.profilePhotoUrl ?? undefined,
      verified: item.verified === true,
      isMinor: item.isMinor === true,
      weeklyAvailability: item.weeklyAvailability,
    }));
  }, [resultItems, locale, localizeSearchCategory]);

  /* ----- derived view state ----- */
  const total = data?.total ?? 0;
  const pageSize = data?.limit ?? DEFAULT_LIMIT;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const isPageTransition = isPlaceholderData || (isFetching && data != null && data.page !== page);
  const resultsMatchPage = !isPlaceholderData && data?.page === page;

  useEffect(() => {
    if (hasSearchCenter && data && total > 0 && page > totalPages) {
      updateParams({ page: totalPages });
    }
  }, [hasSearchCenter, data, total, page, totalPages, updateParams]);

  const active = searchAllowed && hasSearchCenter;
  const showEmpty =
    active && !isLoading && !isFetching && !isError && (total === 0 || (resultsMatchPage && cardItems.length === 0));
  const showResultCards = active && !isError && resultsMatchPage && cardItems.length > 0;
  const showResultLoading = active && !isError && (isLoading || isPageTransition);
  const showResultsRegion =
    active && !isError && !showEmpty && (showResultCards || showResultLoading || total > 0);
  const toolbarLoading = isLoading || isPending || isPageTransition;

  useEffect(() => {
    if (!hasSearchCenter || !searchAllowed) return;
    // The app scrolls on <body> (html and body both clip), so move both scrollers.
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  }, [page, hasSearchCenter, searchAllowed]);

  const whenError = whenFilterError(when);
  const whenErrorText =
    whenError === "incomplete" ? tWhen("incomplete") : whenError === "order" ? tWhen("order") : null;
  const hasDate = !!when.date;
  // Server and first client render must agree, so "today" is only known after mount.
  const minDate = useSyncExternalStore(subscribeNever, todayIso, () => undefined);

  const formatAmount = searchLabels.filters.priceAmount;
  const priceCapText = `${formatAmount(SEARCH_PRICE_MAX)}+`;
  const priceWhole = localPrice[0] <= SEARCH_PRICE_MIN && localPrice[1] >= SEARCH_PRICE_MAX;
  const priceValueText = priceWhole
    ? searchLabels.filters.anyPrice
    : searchLabels.filters.priceRangeValue(
        formatAmount(localPrice[0]),
        localPrice[1] >= SEARCH_PRICE_MAX ? priceCapText : formatAmount(localPrice[1]),
      );
  const priceActive = searchMinPrice != null || searchMaxPrice != null;

  /* ----- active filters, as chips (built from the URL, so deep links show up too) ----- */
  const activeFilters = useMemo(() => {
    const chips: Array<{ key: FilterKey; label: string }> = [];
    const keyword = q?.trim();
    if (keyword) chips.push({ key: "keyword", label: t("chipKeyword", { keyword }) });
    if (when.date) {
      const day = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" }).format(
        localDate(when.date),
      );
      // Only a complete, ordered window is sent to the API, so only that is shown.
      const window = whenFilterParams(when);
      if (window.startTime && window.endTime) {
        const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
        chips.push({
          key: "when",
          label: t("chipWhen", {
            day,
            from: time.format(localDate(when.date, window.startTime)),
            to: time.format(localDate(when.date, window.endTime)),
          }),
        });
      } else {
        chips.push({ key: "when", label: day });
      }
    }
    if (searchMinPrice != null || searchMaxPrice != null) {
      const amount = searchLabels.filters.priceAmount;
      chips.push({
        key: "price",
        label: searchLabels.filters.priceRangeValue(
          amount(urlPriceMin),
          urlPriceMax >= SEARCH_PRICE_MAX ? `${amount(SEARCH_PRICE_MAX)}+` : amount(urlPriceMax),
        ),
      });
    }
    if (ratingFromUrl !== "any") {
      chips.push({ key: "rating", label: searchLabels.filters.starsPlus(ratingFromUrl) });
    }
    if (verifiedOnly) chips.push({ key: "verified", label: searchLabels.filters.backgroundCheck });
    return chips;
  }, [
    q,
    when,
    locale,
    searchMinPrice,
    searchMaxPrice,
    urlPriceMin,
    urlPriceMax,
    ratingFromUrl,
    verifiedOnly,
    searchLabels.filters,
    t,
  ]);
  const filterCount = activeFilters.length;

  const postalFieldError = postalError
    ? isGeocodingUnavailable
      ? searchLabels.geocodingUnavailableRetry
      : searchLabels.postalNotFound
    : locationError;

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, total);
  const countHeading = postalCode?.trim()
    ? t("resultsNearPostal", { count: total, postal: postalCode.trim().toUpperCase().replaceAll(" ", "\u00a0") })
    : t("resultsNearYou", { count: total });
  const heading = !active
    ? searchLabels.pageTitle
    : (showResultsRegion && data) || showEmpty
      ? countHeading
      : isError
        ? searchLabels.pageTitle
        : t("searchingTitle");
  const subheading = !active
    ? searchLabels.pageSubtitle
    : showResultsRegion && data && totalPages > 1 && !toolbarLoading
      ? searchLabels.toolbar.showingRange(rangeStart, rangeEnd, total)
      : null;

  const jobHref = jobFromSearch(q || categoryOptions.find((c) => c.id === validCategoryId)?.name, postalCode);
  const hasEmptyStateFilters =
    !!q ||
    !!validCategoryId ||
    searchLat !== undefined ||
    searchMinPrice !== undefined ||
    searchMaxPrice !== undefined ||
    searchMinRating !== undefined ||
    !!postalCode?.trim();

  return (
    <ErrorBoundary>
      <Page>
        <WelperPreviewDialog
          welperId={profileDialogWelperId}
          serviceScope={scope}
          photos={profileDialogData?.portfolioPhotos}
          area={[profileDialogData?.serviceAreaInfo?.city, profileDialogData?.serviceAreaInfo?.province].filter(Boolean).join(", ")}
          open={!!profileDialogWelperId}
          onOpenChange={(open) => !open && setProfileDialogWelperId(null)}
          profile={profileDialogProfile}
          loading={profileDialogLoading}
          availabilityLabels={availabilityLabels}
          availabilityLocale={locale}
          labels={searchLabels.profileDialog}
          onBook={(offering, typeId) => {
            if (!searchAllowed || !profileDialogWelperId) return;
            const options = profileDialogProfile?.serviceOfferings;
            const selected = offering ?? (options?.length === 1 ? options[0] : undefined);
            if (selected) bookService(profileDialogWelperId, selected, typeId);
            else openServiceSelection(profileDialogWelperId);
          }}
        />
        <ServiceSelectDialog
          open={!!serviceSelectionWelperId}
          onOpenChange={(open) => !open && setServiceSelectionWelperId(null)}
          profile={serviceSelectionProfile}
          loading={serviceSelectionProfileLoading}
          labels={searchLabels.serviceDialog}
          onSelect={(offering) => serviceSelectionWelperId && bookService(serviceSelectionWelperId, offering)}
        />
        {bookingGate.dialogs}

        {!searchAllowed ? (
          <Callout
            tone="amber"
            role="status"
            title={searchLabels.emailVerificationRequired}
            action={
              <LinkBtn
                variant="secondary"
                size="sm"
                href={verificationHref(sessionEmail ?? "", "/dashboard/search")}
              >
                {searchLabels.verifyEmail}
              </LinkBtn>
            }
          >
            {searchLabels.emailVerificationDescription}
          </Callout>
        ) : null}

        <div
          className={searchAllowed ? "nx-col nx-gap-5" : "nx-col nx-gap-5 nx-search-gated"}
          inert={!searchAllowed}
        >
          <SearchEditor compact={active && !postalFieldError} postal={postalCode}
            category={selection.selected.length > 1 ? selection.selected.map((c) => categoryDisplayName(c.name)).join(", ") : categoryOptions.find((item) => item.id === validCategoryId)?.name}>
            <form className="nx-card nx-search-form" aria-label={t("formAria")} onSubmit={handleSubmit}>
              <FormLine>
                <Field label={searchLabels.hero.postalAria} flex="1 1 150px">
                  {({ id }) => (
                    <Input
                      id={id}
                      type="text"
                      autoComplete="postal-code"
                      placeholder={t("postalPlaceholder")}
                      value={localPostalCode}
                      onChange={(e) => setLocalPostalCode(e.target.value)}
                      aria-describedby={postalFieldError ? POSTAL_ERROR_ID : undefined}
                      aria-invalid={postalFieldError ? true : undefined}
                    />
                  )}
                </Field>
                <div className="nx-search-form-actions">
                  <Btn variant="secondary" onClick={handleUseMyLocation} disabled={locationLoading}>
                    <MapPin size={16} aria-hidden />
                    <span className="nx-search-locate-text">
                      {locationLoading ? searchLabels.hero.detecting : searchLabels.hero.useMyLocation}
                    </span>
                  </Btn>
                </div>
                <Field label={searchLabels.filters.serviceCategory} flex="2 1 220px">
                  {({ id }) => (
                    <div className="nx-search-category">
                      <span aria-hidden="true">
                        <CategoryIcon name={categoriesData?.find((item) => item.id === validCategoryId)?.name ?? ""} size={20} />
                      </span>
                      <Select
                        id={id}
                        key={selection.selected.length > 1 ? validCategoryId : categoryOptions.length}
                        value={validCategoryId ?? ANY}
                        onChange={(next) => handleCategoryChange(next || undefined)}
                      >
                        <option value={ANY}>{searchLabels.filters.anyCategory}</option>
                        {selection.selected.length > 1 && <option value={validCategoryId}>{selection.selected.map((c) => categoryDisplayName(c.name)).join(", ")}</option>}
                        {categoryOptions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                </Field>
                <div className="nx-search-form-actions">
                  <Btn type="submit" disabled={isLoading || !localPostalCode.trim()}>
                    {isLoading ? searchLabels.hero.searching : searchLabels.hero.search}
                  </Btn>
                </div>
              </FormLine>
              {postalFieldError ? (
                <span id={POSTAL_ERROR_ID} className="nx-error" role="alert">
                  {postalFieldError}
                </span>
              ) : null}
            </form>
          </SearchEditor>
          <ServiceChoices selection={selection} onChange={handleCategoryChange} />

          <div className="nx-search-head">
            <div className="nx-search-head-text">
              <h1 className="nx-search-h1">{heading}</h1>
              {subheading ? <span className="nx-muted">{subheading}</span> : null}
            </div>
            <Btn
              ref={filtersButtonRef}
              variant="secondary"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              aria-controls={FILTERS_PANEL_ID}
            >
              <SlidersHorizontal size={16} aria-hidden />
              {t("filtersButton", { count: filterCount })}
            </Btn>
            {showResultsRegion ? (
              <Select
                className="nx-search-sort"
                aria-label={searchLabels.toolbar.sortAria}
                value={sort}
                disabled={toolbarLoading}
                onChange={(next) => updateParams({ sort: next as SortValue, page: undefined })}
              >
                <option value="relevance">
                  {t("sortOption", { label: searchLabels.toolbar.sortRelevance })}
                </option>
                <option value="price">{t("sortOption", { label: searchLabels.toolbar.sortPrice })}</option>
                {hasSearchCenter ? (
                  <option value="distance">
                    {t("sortOption", { label: searchLabels.toolbar.sortDistance })}
                  </option>
                ) : null}
              </Select>
            ) : null}
          </div>

          {filtersOpen ? (
            <Card id={FILTERS_PANEL_ID} className="nx-search-filters" aria-label={t("filtersAria")}>
              <Field label={searchLabels.filters.keyword} flex="1 1 100%">
                {({ id }) => (
                  <Input
                    id={id}
                    type="text"
                    placeholder={searchLabels.filters.keywordPlaceholder}
                    value={localKeyword}
                    onChange={(e) => setLocalKeyword(e.target.value)}
                  />
                )}
              </Field>
              <div className="nx-search-when">
                <div className="nx-form-line">
                  <Field label={tWhen("date")}>
                    {({ id }) => (
                      <Input
                        id={id}
                        type="date"
                        min={minDate}
                        value={when.date}
                        onChange={(e) =>
                          handleWhenChange(
                            e.target.value
                              ? { ...when, date: e.target.value }
                              : { date: "", startTime: "", endTime: "" },
                          )
                        }
                      />
                    )}
                  </Field>
                  <Field label={tWhen("from")}>
                    {({ id }) => (
                      <Input
                        id={id}
                        type="time"
                        step={900}
                        disabled={!hasDate}
                        value={when.startTime}
                        aria-invalid={whenError ? true : undefined}
                        aria-describedby={hasDate ? WHEN_HINT_ID : undefined}
                        onChange={(e) => handleWhenChange({ ...when, startTime: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label={tWhen("to")}>
                    {({ id }) => (
                      <Input
                        id={id}
                        type="time"
                        step={900}
                        disabled={!hasDate}
                        value={when.endTime}
                        aria-invalid={whenError ? true : undefined}
                        aria-describedby={hasDate ? WHEN_HINT_ID : undefined}
                        onChange={(e) => handleWhenChange({ ...when, endTime: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                {hasDate ? (
                  <span
                    id={WHEN_HINT_ID}
                    className={whenError ? "nx-error" : "nx-hint"}
                    role={whenError ? "alert" : undefined}
                  >
                    {whenErrorText ?? tWhen("hint")}
                  </span>
                ) : null}
              </div>
              <div className="nx-search-price" role="group" aria-labelledby="nx-search-price-label">
                <div className="nx-row nx-between nx-gap-3">
                  <span id="nx-search-price-label" className="nx-label">
                    {searchLabels.filters.priceRange}
                  </span>
                  <span className={`nx-badge ${priceActive ? "nx-badge-green" : "nx-badge-gray"}`}>
                    {priceValueText}
                  </span>
                </div>
                <RangeSlider
                  thumbLabels={[
                    `${searchLabels.filters.priceAria} — min`,
                    `${searchLabels.filters.priceAria} — max`,
                  ]}
                  valueText={(amount) => (amount >= SEARCH_PRICE_MAX ? priceCapText : formatAmount(amount))}
                  value={localPrice}
                  onChange={setLocalPrice}
                  onCommit={handlePriceCommit}
                  min={SEARCH_PRICE_MIN}
                  max={SEARCH_PRICE_MAX}
                  step={SEARCH_PRICE_STEP}
                  active={priceActive}
                />
                <div className="nx-search-price-scale" aria-hidden>
                  <span>{formatAmount(SEARCH_PRICE_MIN)}</span>
                  <span>{priceCapText}</span>
                </div>
              </div>
              <Field label={searchLabels.filters.minRating} flex="1 1 160px">
                {({ id }) => (
                  <Select
                    id={id}
                    value={ratingFromUrl}
                    onChange={(next) => {
                      const rating = next as RatingValue;
                      updateParams({
                        minRating: rating === "any" ? undefined : parseFloat(rating),
                        page: undefined,
                      });
                    }}
                  >
                    {RATING_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === "any" ? searchLabels.filters.anyRating : searchLabels.filters.starsPlus(opt)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <div className="nx-search-verified">
                <span className="nx-col">
                  <span className="nx-label">{searchLabels.filters.backgroundCheck}</span>
                  <span className="nx-hint">{searchLabels.filters.backgroundCheckHint}</span>
                </span>
                <Switch
                  checked={verifiedOnly}
                  onChange={(value) => updateParams({ verifiedOnly: value || undefined, page: undefined })}
                  label={searchLabels.filters.backgroundCheckAria}
                />
              </div>
            </Card>
          ) : null}

          {filterCount > 0 ? (
            <div className="nx-search-active" role="group" aria-label={t("activeFilters")}>
              <ul className="nx-search-active-list">
                {activeFilters.map((filter) => (
                  <li key={filter.key}>
                    <button
                      type="button"
                      className="nx-search-active-chip"
                      aria-label={t("removeFilter", { label: filter.label })}
                      onClick={() => handleRemoveFilter(filter.key)}
                    >
                      <span className="nx-search-active-text">{filter.label}</span>
                      <X size={16} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="nx-link" onClick={handleClearFilters}>
                {t("clearAll")}
              </button>
            </div>
          ) : null}
          {whenErrorText && !filtersOpen ? (
            <span className="nx-error" role="alert">
              {whenErrorText}
            </span>
          ) : null}
        </div>

        <p className="nx-sr" role="status">
          {showResultLoading ? searchLabels.toolbar.loading : active && !isError ? heading : ""}
        </p>

        {searchAllowed && !hasSearchCenter ? (
          <Card className="nx-card-pad" aria-labelledby="nx-search-start-title">
            <h2 id="nx-search-start-title" className="nx-h2">
              {t("startTitle")}
            </h2>
            <p className="nx-muted" style={{ margin: 0 }}>
              {searchLabels.locationPrompt}
            </p>
            {quickCategories.length > 0 ? (
              <>
                <span id="nx-search-quick-label" className="nx-label">
                  {searchLabels.hero.browseByCategory}
                </span>
                <div className="nx-chips" role="group" aria-labelledby="nx-search-quick-label">
                  {quickCategories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      className="nx-chip"
                      aria-pressed={selection.parent?.id === category.id}
                      aria-label={searchLabels.hero.searchInCategoryAria(category.label)}
                      onClick={() =>
                        handleCategoryChange(selection.parent?.id === category.id ? undefined : category.id)
                      }
                    >
                      <CategoryIcon name={category.name} size={20} />
                      {category.label}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </Card>
        ) : null}

        {isError && !postalError && !showResultsRegion ? (
          <Callout
            tone="red"
            role="alert"
            action={
              <Btn variant="secondary" size="sm" onClick={() => refetch()}>
                {searchLabels.tryAgain}
              </Btn>
            }
          >
            {searchLabels.loadError}{" "}
            {error instanceof Error && error.message ? error.message : searchLabels.genericError}{" "}
            {searchLabels.tryAgain},{" "}
            <a className="nx-link" href="mailto:support@welpco.com">
              {searchLabels.contactSupport}
            </a>
            .
          </Callout>
        ) : null}

        {showResultsRegion ? (
          <>
            {showResultCards ? (
              <ul className="nx-search-results" aria-label={searchLabels.resultsHeading}>
                {cardItems.map((item) => (
                  <li key={item.welperId}>
                    <SearchResultCard
                      item={item}
                      availabilityLabels={availabilityLabels}
                      onView={openProfileDialog}
                      onBook={openServiceSelection}
                    />
                  </li>
                ))}
              </ul>
            ) : showResultLoading ? (
              <SearchResultsSkeleton />
            ) : null}

            <Pager
              page={page}
              totalPages={totalPages}
              onPage={(next) => {
                if (!isPageTransition) updateParams({ page: next });
              }}
              labels={{
                nav: tCommon("pages"),
                previous: tCommon("previous"),
                next: tCommon("next"),
                status: searchLabels.pageOf(page, totalPages),
              }}
            />

            <p className="nx-muted nx-search-foot">
              {t.rich("notFinding", {
                link: (chunks) => (
                  <Link className="nx-link" href={jobHref}>
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </>
        ) : null}

        {showEmpty ? (
          <Card>
            <EmptyState
              icon={<SearchX size={24} />}
              title={searchLabels.emptyTitle}
              action={
                <div className="nx-row nx-gap-2" style={{ justifyContent: "center" }}>
                  <Btn variant="secondary" onClick={selection.selected.length
                    ? () => handleCategoryChange(selection.parent?.id)
                    : handleClearAll}>
                    {selection.selected.length > 0 && selection.parent
                      ? searchLabels.filters.allInCategory(categoryDisplayName(selection.parent.name))
                      : hasEmptyStateFilters ? searchLabels.clearSearchFilters : searchLabels.browseCategories}
                  </Btn>
                  <LinkBtn href={jobHref}>{marketplaceLabels.searchEmpty.postJob}</LinkBtn>
                </div>
              }
            >
              {searchLabels.emptyDescription}
            </EmptyState>
          </Card>
        ) : null}
      </Page>
    </ErrorBoundary>
  );
}
