import { Illustration } from "@/components/illustration";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, FlatList, Platform, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ApiClientError, type SearchResultItem } from "@welpco/api-client";
import { bookingSearch, serviceSelection, validateCategoryId } from "@welpco/domain";
import {
  Button,
  Sheet,
  BottomBar,
  Chip,
  ChipRow,
  EmptyState,
  IconButton,
  PAGE_GUTTER,
  SPACE,
  Screen,
  SearchField,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useDiscoveryCategories, useSearchWelpers } from "@/data/discovery";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { formatTimeRange } from "@/features/booking/format";
import { guestResults, rememberGuestResults } from "./guest-results";
import { useBrowsePaths, useBrowseScope } from "@/features/guest/browse-scope";
import { useErrorMessage } from "@/lib/errors";
import { categoryIcon, useCategoryDisplayName } from "./category-display";
import { FiltersSheet, usePriceLabel } from "./filters-sheet";
import { LocationSheet, LocationStatusBanner } from "./location-sheet";
import { searchLocationLabel, useSearchLocation } from "./location-store";
import {
  appliedFilters,
  buildSearchParams,
  countActiveFilters,
  DEFAULT_FILTERS,
  isPostalCodeError,
  parseSearchRouteParams,
  timeWindowError,
  withoutFilter,
  type AppliedFilter,
  type SearchFilters,
} from "./search-params";
import { useDeviceLocation } from "./use-device-location";
import { WelperResultCard, WelperResultCardSkeleton } from "./welper-result-card";

function SkeletonList() {
  const t = useTranslations("mobile.explore.search");
  return (
    <View style={styles.list} accessible accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
      {[0, 1, 2, 3].map((i) => (
        <WelperResultCardSkeleton key={i} />
      ))}
    </View>
  );
}

/**
 * Search (docs/mobile-phase-2-plan.md, 2b): keyword, location, category and
 * filters over the public welper search, 12 per page with infinite scroll.
 * Route params: `q`, `categoryId`.
 */
export function SearchScreen() {
  const t = useTranslations("mobile.explore.search");
  const ts = useTranslations("dashboard.search");
  const tl = useTranslations("mobile.explore.location");
  const tc = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const errorMessage = useErrorMessage();
  const categoryName = useCategoryDisplayName();
  const scope = useBrowseScope();
  const routeParams = useLocalSearchParams<{ q?: string; categoryId?: string; resume?: string }>();
  const [restored] = useState(() => guestResults(routeParams.resume));
  const [initial] = useState(() => restored ?? parseSearchRouteParams(routeParams));
  const offset = useRef(restored?.offset ?? 0);

  const [draft, setDraft] = useState(initial.q);
  const [q, setQ] = useState(initial.q);
  const [categoryId, setCategoryId] = useState<string | null>(initial.categoryId);
  const [filters, setFilters] = useState<SearchFilters>(restored?.filters ?? DEFAULT_FILTERS);
  const [servicesOpen, setServicesOpen] = useState(false);
  const filterLabels = useTranslations("mobile.explore.filters");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const listRef = useRef<FlatList<SearchResultItem>>(null);

  const location = useSearchLocation();
  const device = useDeviceLocation();
  const categories = useDiscoveryCategories();

  // Ignore a category id that isn't in the taxonomy (stale link), like web.
  const validCategoryId = categories.data
    ? (validateCategoryId(categoryId ?? undefined, categories.data) ?? null)
    : categoryId;

  const params = useMemo(
    () => buildSearchParams({ location, q, categoryId: validCategoryId, filters }),
    [location, q, validCategoryId, filters],
  );
  const search = useSearchWelpers(params);

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (search.data?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((item) => (seen.has(item.welperId) ? false : (seen.add(item.welperId), true)));
  }, [search.data]);
  const total = search.data?.pages[0]?.total ?? 0;
  const activeFilters = countActiveFilters(filters);
  const narrowed = activeFilters > 0 || !!q || !!validCategoryId;

  const topCategories = useMemo(() => (categories.data ?? []).filter((c) => !c.parentId), [categories.data]);
  const selection = serviceSelection(categories.data, validCategoryId);
  const { parent, children, selected } = selection;

  const scrollToTop = useCallback(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }), []);
  const pickCategory = (id: string | null) => {
    setCategoryId(id);
    scrollToTop();
  };
  const serviceChips = parent && children.length ? (
    <>
      <Chip label={t("allInCategory", { category: categoryName(parent.name) })}
        selected={!selected.length} onPress={() => pickCategory(parent.id)} />
      {children.map((child) => (
        <Chip key={child.id} label={categoryName(child.name)}
          selected={selected.some((item) => item.id === child.id)}
          onPress={() => pickCategory(selection.toggle(child.id) ?? null)} />
      ))}
    </>
  ) : null;
  const submit = (value: string) => {
    setQ(value);
    scrollToTop();
  };
  const clearAll = () => {
    setDraft("");
    setQ("");
    setCategoryId(null);
    setFilters(DEFAULT_FILTERS);
  };
  const paths = useBrowsePaths();
  const openWelper = useCallback(
    (welperId: string, distanceKm?: number | null) => {
      if (scope === "guest") {
        rememberGuestResults({ welperId, q, categoryId: validCategoryId, filters, offset: offset.current });
      }
      const visit = bookingSearch({ ...filters, postalCode: location?.postalCode });
      router.push(paths.welper(welperId, distanceKm, { ...visit, services: selection.scope }));
    },
    [filters, location, paths, q, router, scope, validCategoryId, selection.scope],
  );

  const locale = useLocale();
  const priceLabel = usePriceLabel();
  const applied = appliedFilters(filters);
  const filterLabel = (filter: AppliedFilter): string => {
    switch (filter) {
      case "date": {
        const day = new Intl.DateTimeFormat(dateLocale(locale), { weekday: "short", month: "short", day: "numeric" }).format(
          new Date(`${filters.date}T12:00:00`),
        );
        return filters.startTime && filters.endTime && timeWindowError(filters) === null
          ? `${day}, ${formatTimeRange(filters.startTime, filters.endTime, dateLocale(locale))}`
          : day;
      }
      case "price":
        return priceLabel(filters.price);
      case "minRating":
        return ts("filters.starsPlus", { rating: new Intl.NumberFormat(locale).format(filters.minRating ?? 0) });
      case "verifiedOnly":
        return ts("filters.backgroundCheck");
    }
  };
  const removeFilter = (filter: AppliedFilter) => {
    setFilters((prev) => withoutFilter(prev, filter));
    scrollToTop();
  };

  const locationLabel = searchLocationLabel(location);
  const locationChip = !location ? tl("set") : (locationLabel ?? tl("nearYouShort"));

  const header = (
    <>
      <View style={styles.searchRow}>
        <IconButton
          icon={Platform.OS === "ios" ? "chevron-back" : "arrow-back"}
          variant="surface"
          accessibilityLabel={tc("back")}
          onPress={() => router.back()}
        />
        <SearchField
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            if (!text.trim() && q) submit("");
          }}
          onSubmit={submit}
          placeholder={t("placeholder")}
          clearLabel={t("clear")}
          autoFocus={!restored && !initial.q && !initial.categoryId}
          style={styles.flex}
        />
      </View>
      <ChipRow accessibilityLabel={t("refineLabel")}>
        <Chip
          icon={location?.source === "device" ? "navigate-outline" : "location-outline"}
          label={locationChip}
          accessibilityLabel={location ? `${tl("near", { place: locationChip })}. ${tl("change")}` : tl("set")}
          onPress={() => setLocationOpen(true)}
        />
        <Chip
          icon="options-outline"
          label={ts("filters.title")}
          count={activeFilters > 0 ? activeFilters : undefined}
          accessibilityLabel={
            activeFilters > 0 ? t("filtersActive", { count: activeFilters }) : ts("filters.title")
          }
          onPress={() => setFiltersOpen(true)}
        />
        {applied.map((filter) => {
          const label = filterLabel(filter);
          return (
            <Chip
              key={filter}
              label={label}
              trailingIcon="close"
              accessibilityLabel={t("removeFilter", { filter: label })}
              onPress={() => removeFilter(filter)}
            />
          );
        })}
      </ChipRow>
      <ChipRow accessibilityLabel={ts("filters.serviceCategory")}>
        <Chip label={t("allCategories")} selected={!validCategoryId} onPress={() => pickCategory(null)} />
        <Chip label={ts("filters.serviceCategory")} icon="options-outline"
          count={selected.length || undefined} onPress={() => setServicesOpen(true)} />
        {topCategories.map((category) => (
          <Chip
            key={category.id}
            label={categoryName(category.name)}
            icon={categoryIcon(category.name)}
            selected={parent?.id === category.id}
            onPress={() => pickCategory(parent?.id === category.id ? null : category.id)}
          />
        ))}
      </ChipRow>
      {serviceChips && parent && <ChipRow key={parent.id} accessibilityLabel={categoryName(parent.name)}>
        {serviceChips}
      </ChipRow>}
    </>
  );

  const scrollable = (node: ReactNode) => (
    <ScrollView contentContainerStyle={styles.stateScroll} keyboardShouldPersistTaps="handled">
      {node}
    </ScrollView>
  );

  let body: ReactNode;
  if (!location) {
    body = scrollable(
      <View style={styles.state}>
        <LocationStatusBanner status={device.status} />
        <EmptyState
          icon="location-outline"
          title={t("noLocationTitle")}
          message={t("noLocationMessage")}
          actionLabel={tl("useMyLocation")}
          onAction={() => void device.locate()}
          secondaryActionLabel={tl("enterPostal")}
          onSecondaryAction={() => setLocationOpen(true)}
        />
      </View>
    );
  } else if (search.isPending) {
    body = <SkeletonList />;
  } else if (search.isError && items.length === 0) {
    const error = search.error;
    if (isPostalCodeError(error, location)) {
      const disabled = error instanceof ApiClientError && error.statusCode === 503;
      body = scrollable(
        <View style={styles.state}>
          <EmptyState
            icon="location-outline"
            color="warning"
            title={t("postalErrorTitle")}
            message={disabled ? ts("geocodingUnavailable") : ts("postalNotFound")}
            actionLabel={tl("enterPostal")}
            onAction={() => setLocationOpen(true)}
            secondaryActionLabel={tl("useMyLocation")}
            onSecondaryAction={() => void device.locate()}
          />
          <LocationStatusBanner status={device.status} />
        </View>
      );
    } else {
      body = scrollable(
        <EmptyState
          icon="cloud-offline-outline"
          color="neutral"
          title={ts("loadError")}
          message={errorMessage(error, t("errorMessage"))}
          actionLabel={ts("tryAgain")}
          onAction={() => void search.refetch()}
          style={styles.state}
        />
      );
    }
  } else {
    body = (
      <FlatList
        ref={listRef}
        data={items}
        contentOffset={restored ? { x: 0, y: restored.offset } : undefined}
        onScroll={scope === "guest" ? (event) => { offset.current = event.nativeEvent.contentOffset.y; } : undefined}
        keyExtractor={(item) => item.welperId}
        renderItem={({ item }) => <WelperResultCard item={item} onPress={openWelper} />}
        contentContainerStyle={styles.list}
        style={search.isPlaceholderData ? styles.stale : null}
        accessibilityState={{ busy: search.isPlaceholderData }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (search.hasNextPage && !search.isFetchingNextPage && !search.isPlaceholderData) {
            void search.fetchNextPage();
          }
        }}
        refreshControl={
          <RefreshControl
            refreshing={search.isRefetching && !search.isFetchingNextPage && !search.isPlaceholderData}
            onRefresh={() => void search.refetch()}
            tintColor={colors.roles.primary[9]}
            colors={[colors.roles.primary[9]]}
            progressBackgroundColor={colors.surface}
          />
        }
        ListHeaderComponent={
          items.length > 0 ? (
            <View style={styles.summary}>
              <Text weight="semibold" color="primary" accessibilityLiveRegion="polite" style={styles.flex}>
                {locationLabel
                  ? t("foundNear", { count: total, place: locationLabel.replace(/ /g, "\u00a0") })
                  : ts("resultsList.welpersFound", { count: total })}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityHint={t("sortHint")}
                onPress={() => setFiltersOpen(true)}
                style={styles.sort}
              >
                <Text size="2" weight="medium" color="primary" align="right" style={styles.sortLabel}>
                  {t(`sorted.${filters.sort}`)}
                </Text>
              </Pressable>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            illustration={<Illustration name="search" />}
            title={selected.length
              ? t("noServiceMatches", { services: selected.map((item) => categoryName(item.name)).join(", ") })
              : ts("emptyTitle")}
            message={narrowed ? t("emptyNarrowedMessage") : t("emptyMessage")}
            actionLabel={parent && selected.length ? t("allInCategory", { category: categoryName(parent.name) })
              : narrowed ? t("clearAll") : tl("change")}
            onAction={parent && selected.length ? () => pickCategory(parent.id)
              : narrowed ? clearAll : () => setLocationOpen(true)}
            secondaryActionLabel={narrowed ? tl("change") : undefined}
            onSecondaryAction={narrowed ? () => setLocationOpen(true) : undefined}
          />
        }
        ListFooterComponent={
          search.isFetchingNextPage ? (
            <WelperResultCardSkeleton />
          ) : search.isFetchNextPageError ? (
            <View style={styles.footer}>
              <Text size="2" color="muted" align="center">
                {t("moreError")}
              </Text>
              <Button variant="soft" size="2" onPress={() => void search.fetchNextPage()}>
                {ts("tryAgain")}
              </Button>
            </View>
          ) : items.length > 0 && !search.hasNextPage ? (
            <Text size="2" color="muted" align="center" style={styles.footer}>
              {t("endOfList")}
            </Text>
          ) : undefined
        }
      />
    );
  }

  return (
    <Screen scroll={false} header={header} contentStyle={styles.body} edges={["top", "left", "right"]}>
      {body}
      <Sheet visible={servicesOpen} onClose={() => setServicesOpen(false)}
        title={ts("filters.serviceCategory")} closeLabel={tc("close")}>
        <ScrollView contentContainerStyle={styles.serviceSheet}>
          <View style={styles.wrap}>
            <Chip label={t("allCategories")} selected={!parent} onPress={() => pickCategory(null)} />
            {topCategories.map((item) => (
              <Chip key={item.id} label={categoryName(item.name)} selected={parent?.id === item.id}
                onPress={() => pickCategory(item.id)} />
            ))}
          </View>
          {serviceChips && parent && <>
            <Text weight="semibold">{categoryName(parent.name)}</Text>
            <View style={styles.wrap}>{serviceChips}</View>
          </>}
        </ScrollView>
        <BottomBar><Button onPress={() => setServicesOpen(false)}>{filterLabels("apply")}</Button></BottomBar>
      </Sheet>
      <FiltersSheet
        visible={filtersOpen}
        value={filters}
        onApply={(next) => {
          setFilters(next);
          scrollToTop();
        }}
        onClose={() => setFiltersOpen(false)}
      />
      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  serviceSheet: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  flex: { flex: 1 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] + 2 },
  body: { paddingHorizontal: 0, paddingVertical: 0 },
  list: { paddingHorizontal: PAGE_GUTTER, paddingTop: SPACE["2"], paddingBottom: SPACE["8"], gap: SPACE["3"] },
  stale: { opacity: 0.55 },
  summary: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  sort: { minHeight: 44, maxWidth: "46%", justifyContent: "center" },
  sortLabel: { textDecorationLine: "underline" },
  state: { paddingHorizontal: PAGE_GUTTER, gap: SPACE["4"] },
  stateScroll: { flexGrow: 1, paddingBottom: SPACE["8"] },
  footer: { paddingVertical: SPACE["4"], gap: SPACE["2"], alignItems: "center" },
});
