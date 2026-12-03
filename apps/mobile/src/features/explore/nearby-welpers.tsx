import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { SPACE, SectionHeader } from "@welpco/ui-native";
import { useSearchWelpers } from "@/data/discovery";
import { useBrowsePaths } from "@/features/guest/browse-scope";
import { useTranslations } from "@/i18n";
import { useSearchLocation } from "./location-store";
import { buildSearchParams, DEFAULT_FILTERS } from "./search-params";
import { WelperResultCard, WelperResultCardSkeleton } from "./welper-result-card";

const SHOWN = 3;

/**
 * A first look at who is available around the chosen area, so people see
 * faces and prices before they search. Hidden until an area is set, and when
 * the search fails or finds nobody (the search screen explains those).
 */
export function NearbyWelpers() {
  const t = useTranslations("mobile.explore.nearby");
  const router = useRouter();
  const paths = useBrowsePaths();
  const location = useSearchLocation();
  const params = useMemo(() => buildSearchParams({ location, filters: DEFAULT_FILTERS }), [location]);
  const search = useSearchWelpers(params);
  const open = useCallback(
    (welperId: string, distanceKm?: number | null) => router.push(paths.welper(welperId, distanceKm)),
    [paths, router],
  );

  if (!params) return null;
  const items = (search.data?.pages[0]?.items ?? []).slice(0, SHOWN);
  if (!search.isPending && items.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionHeader title={t("title")} actionLabel={t("seeAll")} onAction={() => router.push(paths.search())} />
      {search.isPending
        ? [0, 1].map((i) => <WelperResultCardSkeleton key={i} />)
        : items.map((item) => <WelperResultCard key={item.welperId} item={item} onPress={open} />)}
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: SPACE["3"] } });
