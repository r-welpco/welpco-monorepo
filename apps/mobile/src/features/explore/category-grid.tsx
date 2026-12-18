import { Image } from "expo-image";
import { useMemo } from "react";
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import {
  EmptyState,
  Icon,
  RADIUS,
  SPACE,
  Skeleton,
  Text,
  usePressScale,
  useTheme,
} from "@welpco/ui-native";
import { useDiscoveryCategories, type DiscoveryCategory } from "@/data/discovery";
import { useBrowsePaths } from "@/features/guest/browse-scope";
import { useTranslations } from "@/i18n";
import { categoryIcon, useCategoryDisplayName } from "./category-display";

const symbols: Partial<Record<ReturnType<typeof categoryIcon>, number>> = {
  "heart-outline": require("../../../assets/art/heart.png"),
  "paw-outline": require("../../../assets/art/paw.png"),
  "school-outline": require("../../../assets/art/book.png"),
  "leaf-outline": require("../../../assets/art/leaf.png"),
  "fitness-outline": require("../../../assets/art/apple.png"),
  "sparkles-outline": require("../../../assets/art/star.png"),
  "water-outline": require("../../../assets/art/home.png"),
  "hammer-outline": require("../../../assets/art/plug.png"),
};

function rowsOf<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return rows;
}

function CategoryTile({ category }: { category: DiscoveryCategory }) {
  const router = useRouter();
  const press = usePressScale();
  const paths = useBrowsePaths();
  const { colors } = useTheme();
  const t = useTranslations("dashboard.search.hero");
  const displayName = useCategoryDisplayName();
  const label = displayName(category.name);
  const icon = categoryIcon(category.name);
  const symbol = symbols[icon];
  const warm = /paw|leaf|sparkles|hammer/.test(icon);
  return (
    <Pressable
      {...press.handlers}
      onPress={() => router.push(paths.search({ categoryId: category.id }))}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("searchInCategoryAria", { category: label })}
      style={styles.cell}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.tile,
            press.style,
            {
              backgroundColor: pressed ? colors.roles.neutral[3] : colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={[styles.disc, { backgroundColor: warm ? colors.accentSurface : colors.roles.primary[3] }]}>
            {symbol ? (
              <Image source={symbol} style={styles.symbol} accessible={false}
                tintColor={warm ? colors.onAccentSurface : colors.roles.primary[11]} />
            ) : <Icon name={icon} size={20} color={colors.roles.primary[11]} />}
          </View>
          <Text size="2" weight="semibold" style={styles.cell}>
            {label}
          </Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

function GridSkeleton({ columns }: { columns: number }) {
  return (
    <View style={styles.grid} accessible accessibilityState={{ busy: true }}>
      {[0, 1].map((row) => (
        <View key={row} style={styles.row}>
          {Array.from({ length: columns }, (_, i) => <Skeleton key={i} height={64} radius="large" style={styles.cell} />)}
        </View>
      ))}
    </View>
  );
}

/** Responsive grid of top-level categories; each opens search filtered to it. */
export function CategoryGrid() {
  const t = useTranslations("mobile.explore");
  const categories = useDiscoveryCategories();
  const { width, fontScale } = useWindowDimensions();
  const columns = width / fontScale < 360 ? 1 : 2;
  const topLevel = useMemo(() => (categories.data ?? []).filter((c) => !c.parentId), [categories.data]);

  if (categories.isPending) return <GridSkeleton columns={columns} />;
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
      {rowsOf(topLevel, columns).map((row, r) => (
        <View key={row[0]?.id ?? r} style={styles.row}>
          {row.map((category) => (
            <CategoryTile key={category.id} category={category} />
          ))}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={i} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: SPACE["2"] },
  row: { flexDirection: "row", gap: SPACE["2"] },
  cell: { flex: 1 },
  tile: {
    flex: 1,
    minHeight: 64,
    flexDirection: "row",
    paddingVertical: SPACE["2"],
    paddingHorizontal: SPACE["2"],
    gap: SPACE["2"],
    alignItems: "center",
    borderRadius: RADIUS.large,
    borderWidth: 1,
  },
  symbol: { width: 22, height: 22 },
  disc: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.medium,
    borderBottomLeftRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
});
