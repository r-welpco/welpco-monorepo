import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { SearchResultItem } from "@welpco/api-client";
import { formatCad, maskCustomerWelperName, serviceLocality } from "@welpco/domain";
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
  const services = unique([item.title, ...item.categories].map(categoryName));
  const categories = services.join(" · ");
  const tags = services.slice(0, 3);
  const area = serviceLocality(item);
  const minutes = item.responseTimeMinutes;
  const response = minutes == null ? null : minutes < 60
    ? t("repliesMinutes", { minutes: Math.max(1, minutes) })
    : t("repliesHours", { hours: Math.round(minutes / 60) });
  const review = item.reviewSnippet?.trim();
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
    : availableDaysSummary(availability?.days, locale, t("everyDay")) ?? tav("noSlots");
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
    area,
    response,
    review ? t("review", { review }) : null,
    distance,
    `${t("from")} ${price}`,
    availability?.days.some(Boolean) && !availability.adHocOnly ? t("availableOn", { days }) : days,
  ]
    .filter(Boolean)
    .join(", ");

  const meta = [area, distance].filter(Boolean).join(" · ");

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
                  size={16}
                />
              ) : (
                <Text size="2" color="muted">{ratingText}</Text>
              )}
            </View>
          </View>
          {tags.length > 0 || days ? (
            <View style={styles.tags}>
              {tags.map((tag) => (
                <Badge key={tag} size="1" tone="primary">
                  {tag}
                </Badge>
              ))}
              {services.length > tags.length ? <Badge size="1">{"+" + (services.length - tags.length)}</Badge> : null}
              {days ? (
                <Badge size="1" tone="accent" icon="calendar-outline">
                  {days}
                </Badge>
              ) : null}
            </View>
          ) : null}
          {meta ? (
            <View style={styles.location}>
              <Icon name="location-outline" size={16} color="muted" />
              <Text size="2" color="muted" style={styles.shrink}>{meta}</Text>
            </View>
          ) : null}
          {review ? (
            <View style={[styles.quote, { borderLeftColor: colors.border }]}>
              <Text size="2" numberOfLines={2}>“{review}”</Text>
            </View>
          ) : null}
          {verified || response ? (
            <View style={styles.tags}>
              {verified ? (
                <Badge size="1" tone="success" icon="shield-checkmark">{tcard("verifiedBadgePassed")}</Badge>
              ) : null}
              {response ? <Text size="2" color="muted">{response}</Text> : null}
            </View>
          ) : null}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Text size="2" color="muted">{t("from")}</Text>
            <View style={styles.price}>
              <Text size="6" weight="semibold" color="primary" style={styles.tabular}>
                {formatCad(item.hourlyRate, locale)}
              </Text>
              <Text size="1" color="muted">{t("perHourLabel")}</Text>
            </View>
            <View style={styles.action}>
              <Text size="2" weight="semibold" color="primary">{t("view")}</Text>
              <Icon name="arrow-forward" size={16} color="primary" />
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
  identity: { flex: 1, gap: SPACE["2"] },
  nameRow: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] + 2 },
  footer: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"],
    borderTopWidth: 1, paddingTop: SPACE["3"],
  },
  price: { alignItems: "flex-end", maxWidth: "100%" },
  action: { marginLeft: "auto", flexDirection: "row", gap: SPACE["1"], alignItems: "center" },
  tabular: { fontVariant: ["tabular-nums"] },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] + 2 },
  quote: { borderLeftWidth: 3, paddingLeft: SPACE["3"] },
  location: { flexDirection: "row", alignItems: "center", gap: SPACE["1"], maxWidth: "100%" },
  shrink: { flexShrink: 1 },
});
