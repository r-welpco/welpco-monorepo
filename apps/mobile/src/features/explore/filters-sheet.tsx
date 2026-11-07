import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  BottomBar,
  Button,
  Checkbox,
  Chip,
  PAGE_GUTTER,
  SPACE,
  Sheet,
  Text,
} from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { formatCadWhole } from "@/features/welper/format";
import {
  countActiveFilters,
  DEFAULT_FILTERS,
  MIN_RATINGS,
  PRICE_PRESETS,
  SEARCH_SORTS,
  type PricePresetId,
  type SearchFilters,
  type SearchSort,
} from "./search-params";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={title}>
      <Text weight="medium" accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

function usePriceLabel() {
  const t = useTranslations("mobile.explore.filters.price");
  const locale = useLocale();
  return (id: PricePresetId): string => {
    const money = (n: number) => formatCadWhole(n, locale);
    switch (id) {
      case "any":
        return t("any");
      case "under30":
        return t("under", { max: money(30) });
      case "30to50":
        return t("between", { min: money(30), max: money(50) });
      case "50to80":
        return t("between", { min: money(50), max: money(80) });
      case "80plus":
        return t("over", { min: money(80) });
    }
  };
}

export interface FiltersSheetProps {
  visible: boolean;
  value: SearchFilters;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
}

/**
 * Price, rating, background check and sort. Edits a draft; "Show results"
 * applies it, Cancel (or swiping the sheet away) discards it.
 */
export function FiltersSheet({ visible, value, onApply, onClose }: FiltersSheetProps) {
  const t = useTranslations("mobile.explore.filters");
  const tf = useTranslations("dashboard.search.filters");
  const ts = useTranslations("dashboard.search.toolbar");
  const tc = useTranslations("mobile.shell.common");
  const locale = useLocale();
  const priceLabel = usePriceLabel();
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);

  const sortLabel: Record<SearchSort, string> = {
    relevance: ts("sortRelevance"),
    price: ts("sortPrice"),
    distance: ts("sortDistance"),
  };
  const set = <K extends keyof SearchFilters>(key: K, next: SearchFilters[K]) =>
    setDraft((prev) => ({ ...prev, [key]: next }));
  const active = countActiveFilters(draft);

  return (
    <Sheet visible={visible} onClose={onClose} title={tf("title")} closeLabel={tc("cancel")}>
      <ScrollView contentContainerStyle={styles.content}>
        <Group title={t("priceTitle")}>
          {PRICE_PRESETS.map((preset) => (
            <Chip
              key={preset.id}
              label={priceLabel(preset.id)}
              selected={draft.price === preset.id}
              onPress={() => set("price", preset.id)}
            />
          ))}
        </Group>

        <Group title={tf("ratingAria")}>
          <Chip label={tf("anyRating")} selected={draft.minRating == null} onPress={() => set("minRating", null)} />
          {MIN_RATINGS.map((rating) => (
            <Chip
              key={rating}
              icon="star"
              label={tf("starsPlus", { rating: new Intl.NumberFormat(locale).format(rating) })}
              selected={draft.minRating === rating}
              onPress={() => set("minRating", rating)}
            />
          ))}
        </Group>

        <View style={styles.group}>
          <Text weight="medium" accessibilityRole="header">
            {tf("backgroundCheck")}
          </Text>
          <Checkbox
            checked={draft.verifiedOnly}
            onChange={(checked) => set("verifiedOnly", checked)}
            label={tf("backgroundCheckHint")}
            accessibilityLabel={tf("backgroundCheckAria")}
          />
        </View>

        <Group title={ts("sortBy")}>
          {SEARCH_SORTS.map((sort) => (
            <Chip key={sort} label={sortLabel[sort]} selected={draft.sort === sort} onPress={() => set("sort", sort)} />
          ))}
        </Group>
      </ScrollView>
      <BottomBar row>
        <Button
          variant="soft"
          color="neutral"
          disabled={active === 0 && draft.sort === DEFAULT_FILTERS.sort}
          onPress={() => setDraft(DEFAULT_FILTERS)}
        >
          {tf("clear")}
        </Button>
        <Button
          onPress={() => {
            onApply(draft);
            onClose();
          }}
        >
          {t("apply")}
        </Button>
      </BottomBar>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: PAGE_GUTTER, gap: SPACE["6"], paddingBottom: SPACE["8"] },
  group: { gap: SPACE["3"] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
});
