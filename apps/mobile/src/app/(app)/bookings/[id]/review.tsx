import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  Avatar,
  BottomBar,
  Button,
  Card,
  EmptyState,
  Heading,
  IconButton,
  RatingStars,
  Screen,
  Skeleton,
  SPACE,
  Text,
  TextArea,
  useToast,
} from "@welpco/ui-native";
import { createReviewSchema, fieldErrors, REVIEW_COMMENT_MAX } from "@welpco/validation";
import { canReviewBooking } from "@welpco/domain";
import { useBooking, useBookingReview, useSaveReview } from "@/data/bookings";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

type Stars = 1 | 2 | 3 | 4 | 5;

/** Leave or edit a review (modal). One review per booking; completed or payment-released only. */
export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookingId = id ?? "";
  const t = useTranslations("mobile.bookings.review");
  const tForm = useTranslations("dashboard.bookingsDetail.ratingForm");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const format = useBookingFormat();
  const booking = useBooking(bookingId).data;
  const allowed = !!booking && canReviewBooking(booking.status);
  const existing = useBookingReview(bookingId, allowed);
  const save = useSaveReview(bookingId);

  const [rating, setRating] = useState<Stars | null>(null);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<{ rating?: string; comment?: string }>({});
  const [seeded, setSeeded] = useState(false);

  // Editing: start from the saved review once it loads.
  useEffect(() => {
    if (seeded || !(existing.isSuccess || existing.isError)) return;
    if (existing.data) {
      setRating(Math.min(5, Math.max(1, Math.round(existing.data.rating))) as Stars);
      setComment(existing.data.comment ?? "");
    }
    setSeeded(true);
  }, [existing.data, existing.isError, existing.isSuccess, seeded]);

  const isEdit = !!existing.data;
  const schema = createReviewSchema({
    ratingRequired: tForm("validation.ratingRequired"),
    commentMin: tForm.raw("validation.commentMin") as string,
    commentMax: tForm.raw("validation.commentMax") as string,
  });
  const name = booking ? format.welperName(booking) : "";

  async function handleSubmit() {
    if (save.isPending) return;
    const parsed = schema.safeParse({ rating: rating ?? 0, comment });
    if (!parsed.success) {
      setErrors(fieldErrors<"rating" | "comment">(parsed.error));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({
        existing: isEdit,
        params: { rating: parsed.data.rating, comment: parsed.data.comment.trim() || undefined },
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.show({ message: isEdit ? t("updated") : t("saved"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (error) {
      if (handleGuard(error)) return;
      toast.show({ message: errorMessage(error, t("failed")), tone: "danger" });
    }
  }

  const header = (
    <View style={styles.topBar}>
      <Heading size="5" style={styles.title} numberOfLines={1}>
        {isEdit ? t("titleEdit") : t("titleNew")}
      </Heading>
      <IconButton icon="close" variant="surface" accessibilityLabel={t("close")} onPress={() => router.back()} />
    </View>
  );

  const loading = !booking || (allowed && !seeded);
  if (booking && !allowed) {
    return (
      <Screen header={header}>
        <EmptyState icon="star-outline" title={t("notAllowed")} />
      </Screen>
    );
  }

  const left = REVIEW_COMMENT_MAX - comment.length;

  return (
    <Screen
      header={header}
      footer={
        <BottomBar>
          <Button onPress={handleSubmit} loading={save.isPending} disabled={loading}>
            {isEdit ? t("submitEdit") : t("submitNew")}
          </Button>
        </BottomBar>
      }
    >
      {loading ? (
        <View style={styles.center}>
          <Skeleton width={64} height={64} radius="full" />
          <Skeleton width="70%" height={24} />
          <Skeleton width={240} height={44} />
          <Skeleton height={120} radius="large" />
        </View>
      ) : (
        <>
          <View style={styles.center}>
            <Avatar name={name} uri={booking?.welperPhotoUrl} size="5" portrait decorative />
            <Heading size="6" align="center" accessibilityRole="header">
              {t("question", { name })}
            </Heading>
            <Text color="muted" align="center">
              {t("subtitle")}
            </Text>
          </View>

          <Card tone="accent" style={styles.rating}>
            <RatingStars
              value={rating}
              onChange={(n) => {
                setRating(n);
                setErrors((e) => ({ ...e, rating: undefined }));
              }}
              starLabel={(count) => `${t("starLabel", { count })}, ${t(`ratingWords.${count as Stars}`)}`}
              accessibilityLabel={t("ratingQuestion")}
              error={errors.rating}
              size={36}
            />
            <Text
              weight="medium"
              color={rating ? "default" : "muted"}
              accessibilityLiveRegion="polite"
              importantForAccessibility="no"
            >
              {rating ? t(`ratingWords.${rating}`) : t("tapToRate")}
            </Text>
          </Card>

          <TextArea
            label={t("commentLabel")}
            value={comment}
            onChangeText={(v) => {
              setComment(v);
              setErrors((e) => ({ ...e, comment: undefined }));
            }}
            placeholder={t("commentPlaceholder")}
            maxLength={REVIEW_COMMENT_MAX}
            counter={t("charactersLeft", { count: left })}
            error={errors.comment}
            lines={5}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], paddingVertical: SPACE["2"] },
  title: { flex: 1 },
  rating: { alignItems: "center", paddingHorizontal: SPACE["2"] },
  center: { alignItems: "center", gap: SPACE["3"] },
});
