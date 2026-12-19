import { StyleSheet, View } from "react-native";
import { ListSection, RatingStars, SPACE, SectionHeader, SkeletonText, Text } from "@welpco/ui-native";
import { useWelperReviews } from "@/data/discovery";
import { useLocale, useTranslations } from "@/i18n";
import { formatRelativeDate } from "./format";

const SHOWN = 5;

/**
 * Up to five recent customer reviews. Welper→customer reviews aren't part of
 * a welper's score, so they're filtered out (same as web). Hidden when there
 * are none or they fail to load: the hero already says "No reviews yet".
 */
export function useProfileReviews(welperId: string) {
  const { data, isPending, isError } = useWelperReviews(welperId, SHOWN);
  const reviews = isError ? [] : (data?.data ?? []).filter((r) => r.reviewerType === "customer");
  return { reviews, isPending, total: data?.total ?? reviews.length };
}

export function ReviewsSection({ reviews, isPending, total, onLayout }: ReturnType<typeof useProfileReviews> & {
  onLayout: (y: number) => void;
}) {
  const t = useTranslations("mobile.welper.reviews");
  const tp = useTranslations("publicWelperProfile");
  const locale = useLocale();
  if (isPending) {
    return (
      <View style={styles.section} accessible accessibilityState={{ busy: true }}>
        <SectionHeader title={tp("reviewsHeading")} />
        <SkeletonText lines={3} />
      </View>
    );
  }
  if (reviews.length === 0) return null;

  return (
    <View style={styles.section} onLayout={(e) => onLayout(e.nativeEvent.layout.y)}>
      <SectionHeader title={tp("reviewsHeading")} />
      <ListSection footer={total > reviews.length ? tp("showingReviews", { shown: reviews.length, total }) : undefined}>
        {reviews.map((review) => {
          const when = formatRelativeDate(review.createdAt, locale);
          const stars = t("stars", { rating: review.rating });
          return (
            <View
              key={review.id}
              style={styles.review}
              accessible
              accessibilityLabel={[stars, when, review.comment, tp("welpcoCustomer")].filter(Boolean).join(". ")}
            >
              <View style={styles.head}>
                <RatingStars value={review.rating} size={16} accessibilityLabel={stars} />
                <Text size="1" color="muted">
                  {when}
                </Text>
              </View>
              {review.comment ? <Text>{review.comment}</Text> : null}
              <Text size="1" color="muted">
                {tp("welpcoCustomer")}
              </Text>
            </View>
          );
        })}
      </ListSection>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["3"] },
  review: { padding: SPACE["4"], gap: SPACE["2"] },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] },
});
