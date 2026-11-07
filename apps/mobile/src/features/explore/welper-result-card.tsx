import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { SearchResultItem } from "@welpco/api-client";
import { formatCad, maskCustomerWelperName } from "@welpco/domain";
import {
  Avatar,
  Card,
  Icon,
  RatingStars,
  SPACE,
  Skeleton,
  SkeletonText,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { availableDaysSummary } from "@/features/welper/format";
import { useCategoryDisplayName } from "./category-display";

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

export interface WelperResultCardProps {
  item: SearchResultItem;
  onPress: (welperId: string) => void;
}

/** One search result: who, how they're rated, what they do, from what price, which days. */
export const WelperResultCard = memo(function WelperResultCard({ item, onPress }: WelperResultCardProps) {
  const t = useTranslations("mobile.explore.result");
  const tcard = useTranslations("dashboard.search.card");
  const tav = useTranslations("dashboard.welperAvailabilityDisplay");
  const locale = useLocale();
  const { colors } = useTheme();
  const categoryName = useCategoryDisplayName();

  const name = maskCustomerWelperName(item.name, t("welperFallback"));
  const categories = unique(item.categories.map(categoryName)).slice(0, 3).join(" · ");
  const rating = item.rating ?? 0;
  const reviews = item.reviewCount ?? 0;
  const rated = rating > 0 && reviews > 0;
  const ratingText = rated
    ? tcard("ratedAria", { rating: rating.toFixed(2), count: reviews })
    : tcard("noReviewsYet");
  const price = t("perHour", { price: formatCad(item.hourlyRate, locale) });
  const availability = item.weeklyAvailability;
  const days = availability?.adHocOnly
    ? tav("adHocOnly")
    : availableDaysSummary(availability?.days, locale, t("everyDay"));
  const verified = item.verified === true;

  const label = [
    name,
    verified ? tcard("verifiedBadgePassed") : null,
    categories,
    ratingText,
    `${t("from")} ${price}`,
    days ? t("availableOn", { days }) : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Pressable
      onPress={() => onPress(item.welperId)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("openHint")}
    >
      {({ pressed }) => (
        <Card style={pressed ? { backgroundColor: colors.roles.neutral[3] } : null}>
          <View style={styles.top}>
            <Avatar name={name} uri={item.profilePhotoUrl} size="5" verified={verified} decorative />
            <View style={styles.identity}>
              <Text size="4" weight="bold" numberOfLines={1}>
                {name}
              </Text>
              {categories ? (
                <Text size="2" color="muted" numberOfLines={1}>
                  {categories}
                </Text>
              ) : null}
              {rated ? (
                <RatingStars
                  variant="compact"
                  value={rating}
                  locale={locale}
                  countLabel={t("reviewCount", { count: reviews })}
                  accessibilityLabel={ratingText}
                  size={14}
                />
              ) : (
                <Text size="2" color="muted">
                  {t("new")}
                </Text>
              )}
            </View>
            <View style={styles.price}>
              <Text size="1" color="muted">
                {t("from")}
              </Text>
              <Text weight="bold" style={styles.tabular}>
                {price}
              </Text>
            </View>
          </View>
          {item.bioSnippet ? (
            <Text size="2" numberOfLines={2}>
              {item.bioSnippet}
            </Text>
          ) : null}
          {days || item.location ? (
            <View style={styles.meta}>
              {days ? (
                <View style={styles.metaItem}>
                  <Icon name="calendar-outline" size={14} color="muted" />
                  <Text size="1" color="muted" numberOfLines={1} style={styles.shrink}>
                    {days}
                  </Text>
                </View>
              ) : null}
              {item.location ? (
                <View style={styles.metaItem}>
                  <Icon name="location-outline" size={14} color="muted" />
                  <Text size="1" color="muted" numberOfLines={1} style={styles.shrink}>
                    {item.location}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </Card>
      )}
    </Pressable>
  );
});

/** Placeholder with the card's layout. */
export function WelperResultCardSkeleton() {
  return (
    <Card>
      <View style={styles.top}>
        <Skeleton width={64} height={64} radius="full" />
        <View style={styles.identity}>
          <Skeleton width="60%" height={16} radius="small" />
          <Skeleton width="45%" height={12} radius="small" />
          <Skeleton width="35%" height={12} radius="small" />
        </View>
        <Skeleton width={64} height={28} radius="small" />
      </View>
      <SkeletonText lines={2} size="2" />
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  identity: { flex: 1, gap: 2 },
  price: { alignItems: "flex-end", alignSelf: "flex-start", gap: 0 },
  tabular: { fontVariant: ["tabular-nums"] },
  meta: { flexDirection: "row", flexWrap: "wrap", columnGap: SPACE["4"], rowGap: SPACE["1"] },
  metaItem: { flexDirection: "row", alignItems: "center", gap: SPACE["1"], maxWidth: "100%" },
  shrink: { flexShrink: 1 },
});
