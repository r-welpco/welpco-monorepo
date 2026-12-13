import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { SearchResultItem } from "@welpco/api-client";
import { formatCad, maskCustomerWelperName } from "@welpco/domain";
import {
  Avatar,
  Badge,
  Card,
  Icon,
  RatingStars,
  SPACE,
  Skeleton,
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
  onPress: (welperId: string, distanceKm?: number | null) => void;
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
    ? tcard("ratedAria", { rating: rating.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), count: reviews })
    : tcard("noReviewsYet");
  const price = t("perHour", { price: formatCad(item.hourlyRate, locale) });
  const availability = item.weeklyAvailability;
  const days = availability?.adHocOnly
    ? tav("adHocOnly")
    : availableDaysSummary(availability?.days, locale, t("everyDay"));
  const verified = item.verified === true;
  const distance =
    typeof item.distanceKm === "number"
      ? t("distance", { distance: item.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })
      : null;

  const label = [
    name,
    verified ? tcard("verifiedBadgePassed") : null,
    categories,
    ratingText,
    item.location,
    distance,
    `${t("from")} ${price}`,
    days ? t("availableOn", { days }) : null,
  ]
    .filter(Boolean)
    .join(", ");

  const tags = unique(item.categories.map(categoryName)).slice(0, 2);
  const meta = [distance, item.location].filter(Boolean).join(" · ");

  return (
    <Pressable
      onPress={() => onPress(item.welperId, item.distanceKm)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("openHint")}
    >
      {({ pressed }) => (
        <Card style={pressed ? { backgroundColor: colors.roles.neutral[3] } : null}>
          <View style={styles.top}>
            <Avatar name={name} uri={item.profilePhotoUrl} size="5" portrait decorative />
            <View style={styles.identity}>
              <View style={styles.nameRow}>
                <Text size="4" weight="semibold" style={styles.shrink}>
                  {name}
                </Text>
              </View>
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
                <Text size="2" color="muted">{ratingText}</Text>
              )}
            </View>
          </View>
          {tags.length > 0 || days || verified ? (
            <View style={styles.tags}>
              {verified ? (
                <Badge size="1" tone="success" icon="shield-checkmark">{tcard("verifiedBadgePassed")}</Badge>
              ) : null}
              {tags.map((tag) => (
                <Badge key={tag} size="1" tone="primary">
                  {tag}
                </Badge>
              ))}
              {days ? (
                <Badge size="1" tone="accent" icon="calendar-outline">
                  {days}
                </Badge>
              ) : null}
            </View>
          ) : null}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            {meta ? (
              <View style={styles.metaItem}>
                <Icon name="location-outline" size={16} color="muted" />
                <Text size="2" color="muted" style={styles.shrink}>{meta}</Text>
              </View>
            ) : null}
            <View style={styles.price}>
              <Text size="5" weight="semibold" color="primary" style={styles.tabular}>
                {formatCad(item.hourlyRate, locale)}
              </Text>
              <Text size="1" color="muted">{t("perHourLabel")}</Text>
            </View>
          </View>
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
        <Skeleton width={64} height={64} radius="large" />
        <View style={styles.identity}>
          <Skeleton width="60%" height={16} radius="small" />
          <Skeleton width="45%" height={12} radius="small" />
        </View>
      </View>
      <Skeleton width="55%" height={22} radius="full" />
      <View style={styles.top}>
        <Skeleton width="55%" height={14} radius="small" />
        <Skeleton width="35%" height={28} radius="small" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  identity: { flex: 1, gap: SPACE["1"] },
  nameRow: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] + 2 },
  footer: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"],
    borderTopWidth: 1, paddingTop: SPACE["3"],
  },
  price: { marginLeft: "auto", alignItems: "flex-end", maxWidth: "100%" },
  tabular: { fontVariant: ["tabular-nums"] },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] + 2 },
  metaItem: { flexGrow: 1, flexBasis: 120, flexDirection: "row", alignItems: "center", gap: SPACE["1"], maxWidth: "100%" },
  shrink: { flexShrink: 1 },
});
