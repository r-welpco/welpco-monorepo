import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  EmptyState,
  Icon,
  RADIUS,
  SPACE,
  Skeleton,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useDiscoveryCategories, type DiscoveryCategory } from "@/data/discovery";
import { useBrowsePaths } from "@/features/guest/browse-scope";
import { useTranslations } from "@/i18n";
import { categoryIcon, useCategoryDisplayName } from "./category-display";

const COLUMNS = 3;

function rowsOf<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += COLUMNS) rows.push(items.slice(i, i + COLUMNS));
  return rows;
}

function CategoryTile({ category }: { category: DiscoveryCategory }) {
  const router = useRouter();
  const paths = useBrowsePaths();
  const { colors } = useTheme();
  const t = useTranslations("dashboard.search.hero");
  const displayName = useCategoryDisplayName();
  const label = displayName(category.name);
  const tint = colors.roles.primary;
  return (
    <Pressable
      onPress={() => router.push(paths.search({ categoryId: category.id }))}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("searchInCategoryAria", { category: label })}
      style={styles.cell}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.tile,
            {
              backgroundColor: pressed ? colors.roles.neutral[3] : colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={[styles.disc, { backgroundColor: tint[3] }]}>
            <Icon name={categoryIcon(category.name)} size={22} color={tint[11]} />
          </View>
          <Text size="2" weight="medium" align="center" numberOfLines={2}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function GridSkeleton() {
  return (
    <View style={styles.grid} accessible accessibilityState={{ busy: true }}>
      {[0, 1].map((row) => (
        <View key={row} style={styles.row}>
          <Skeleton height={108} radius="large" style={styles.cell} />
          <Skeleton height={108} radius="large" style={styles.cell} />
          <Skeleton height={108} radius="large" style={styles.cell} />
        </View>
      ))}
    </View>
  );
}

/** Three-column grid of top-level categories; each opens search filtered to it. */
export function CategoryGrid() {
  const t = useTranslations("mobile.explore");
  const categories = useDiscoveryCategories();
  const topLevel = useMemo(() => (categories.data ?? []).filter((c) => !c.parentId), [categories.data]);

  if (categories.isPending) return <GridSkeleton />;
  if (categories.isError && topLevel.length === 0) {
    return (
      <EmptyState
        compact
        icon="cloud-offline-outline"
        color="neutral"
        title={t("categoriesErrorTitle")}
        message={t("categoriesErrorMessage")}
        actionLabel={t("retry")}
        onAction={() => void categories.refetch()}
      />
    );
  }
  return (
    <View style={styles.grid}>
      {rowsOf(topLevel).map((row, r) => (
        <View key={row[0]?.id ?? r} style={styles.row}>
          {row.map((category) => (
            <CategoryTile key={category.id} category={category} />
          ))}
          {Array.from({ length: COLUMNS - row.length }, (_, i) => (
            <View key={i} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: SPACE["2"] + 2 },
  row: { flexDirection: "row", gap: SPACE["2"] + 2 },
  cell: { flex: 1 },
  tile: {
    flex: 1,
    minHeight: 108,
    paddingVertical: SPACE["4"],
    paddingHorizontal: SPACE["2"],
    gap: SPACE["2"] + 2,
    alignItems: "center",
    borderRadius: RADIUS.large,
    borderWidth: 1,
  },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
