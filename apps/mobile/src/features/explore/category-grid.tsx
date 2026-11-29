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
  type SemanticRole,
} from "@welpco/ui-native";
import { useDiscoveryCategories, type DiscoveryCategory } from "@/data/discovery";
import { useBrowsePaths } from "@/features/guest/browse-scope";
import { useTranslations } from "@/i18n";
import { categoryIcon, useCategoryDisplayName } from "./category-display";

const TINTS: readonly SemanticRole[] = ["primary", "info", "success", "warning"];

function pairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

function CategoryTile({ category, index }: { category: DiscoveryCategory; index: number }) {
  const router = useRouter();
  const paths = useBrowsePaths();
  const { colors } = useTheme();
  const t = useTranslations("dashboard.search.hero");
  const displayName = useCategoryDisplayName();
  const label = displayName(category.name);
  const tint = colors.roles[TINTS[index % TINTS.length]];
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
          <Text weight="medium" numberOfLines={2}>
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
      {[0, 1, 2].map((row) => (
        <View key={row} style={styles.row}>
          <Skeleton height={104} radius="large" style={styles.cell} />
          <Skeleton height={104} radius="large" style={styles.cell} />
        </View>
      ))}
    </View>
  );
}

/** Two-column grid of top-level categories; each opens search filtered to it. */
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
      {pairs(topLevel).map((row, r) => (
        <View key={row[0]?.id ?? r} style={styles.row}>
          {row.map((category, c) => (
            <CategoryTile key={category.id} category={category} index={r * 2 + c} />
          ))}
          {row.length === 1 ? <View style={styles.cell} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: SPACE["3"] },
  row: { flexDirection: "row", gap: SPACE["3"] },
  cell: { flex: 1 },
  tile: {
    flex: 1,
    minHeight: 104,
    padding: SPACE["4"],
    gap: SPACE["3"],
    borderRadius: RADIUS.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  disc: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
