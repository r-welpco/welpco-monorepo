import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Card, Icon, SPACE, SectionHeader, Text } from "@welpco/ui-native";
import { useSearchWelpers } from "@/data/discovery";
import { useBrowsePaths } from "@/features/guest/browse-scope";
import { useTranslations } from "@/i18n";
import { searchLocationLabel, useSearchLocation } from "./location-store";
import { buildSearchParams, DEFAULT_FILTERS } from "./search-params";
import { WelperResultCard, WelperResultCardSkeleton } from "./welper-result-card";

const SHOWN = 3;

export function NearbyWelpers({ onChangeArea }: { onChangeArea: () => void }) {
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

  const items = (search.data?.pages[0]?.items ?? []).slice(0, SHOWN);
  const place = searchLocationLabel(location);
  const loading = search.isPending || search.isPlaceholderData;
  if (!params || (!loading && !items.length)) {
    return (
      <Card tone="accent" style={styles.section}>
        <View style={styles.heading}>
          <Icon name="location-outline" size={22} color="onAccent" />
          <Text weight="semibold" color="onAccent" style={styles.label}>
            {place ? t("area", { place }) : t("title")}
          </Text>
        </View>
        <Text color="onAccent">{t(!params ? "prompt" : search.isError ? "failed" : "empty")}</Text>
        <Button size="2" variant="outline" onPress={onChangeArea}>
          {t(params ? "change" : "choose")}
        </Button>
      </Card>
    );
  }

  return (
    <View style={styles.section}>
      <SectionHeader title={place ? t("area", { place }) : t("title")} actionLabel={t("seeAll")} onAction={() => router.push(paths.search())} />
      {loading
        ? [0, 1].map((i) => <WelperResultCardSkeleton key={i} />)
        : items.map((item) => <WelperResultCard key={item.welperId} item={item} onPress={open} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["3"] },
  heading: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  label: { flex: 1 },
});
