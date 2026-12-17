import { memo, useMemo } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Avatar, Badge, Button, Icon, CARD_SHADOW, RADIUS, Skeleton, SPACE, Text, useTheme, type IconName } from "@welpco/ui-native";
import { useBookingQuestions } from "@/data/bookings";
import { buildAnswerRows, createQuestionCopy } from "@/features/bookings/answers";
import { bookingWindowEnded } from "@welpco/domain";
import { useTranslations } from "@/i18n";
import { useRequestAmount, type JobFormat } from "./use-job-format";

/** Answers shown on the card before "+N more". */
const ANSWER_PREVIEW = 2;

export interface RequestCardProps {
  booking: BookingItem;
  now: number;
  format: JobFormat;
  onOpen: (booking: BookingItem) => void;
  onAccept: (booking: BookingItem) => void;
  onDecline: (booking: BookingItem) => void;
  accepting: boolean;
  /** Another request is being answered: keep this card's buttons quiet. */
  disabled: boolean;
}

function Line({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={styles.line}>
      <Icon name={icon} size={16} color="muted" style={styles.lineIcon} />
      <Text size="2" color="muted" style={styles.flex}>
        {children}
      </Text>
    </View>
  );
}

/**
 * A pending request with everything needed to decide: who, what, when, where,
 * their answers, and the booking total. Accept is primary; Decline secondary.
 */
export const RequestCard = memo(function RequestCard({
  booking,
  now,
  format,
  onOpen,
  onAccept,
  onDecline,
  accepting,
  disabled,
}: RequestCardProps) {
  const { colors, scheme } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const actionStyle = width / fontScale < 320 ? styles.fullWidth : styles.flex;
  const t = useTranslations("mobile.jobs.requests");
  const tWebDetail = useTranslations("dashboard.bookingsDetail");
  const questions = useBookingQuestions(booking);
  const copy = useMemo(() => createQuestionCopy(format.locale), [format.locale]);

  const pastDate = bookingWindowEnded(booking, now) ? t("elapsed") : null;
  const name = format.customerName(booking);
  const service = format.serviceName(booking);
  const when = format.when(booking);
  const duration = booking.durationMinutes ? format.duration(booking.durationMinutes) : null;
  const city = format.city(booking);
  const requestAmount = useRequestAmount(format);
  const total = requestAmount(booking);
  const answers = buildAnswerRows(booking.answers, questions, copy, tWebDetail("additionalDetail"));
  const notes = booking.notes?.trim();

  const summary = [name, service, when, pastDate, duration, city, total ? [total.label, total.value].join(", ") : null]
    .filter(Boolean)
    .join(", ");

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        scheme === "light" ? styles.raised : null,
      ]}
    >
      <Pressable
        onPress={() => onOpen(booking)}
        accessibilityRole="button"
        accessibilityLabel={summary}
        accessibilityHint={t("openHint")}
        unstable_pressDelay={60}
        style={({ pressed }) => [styles.body, pressed ? { backgroundColor: colors.roles.neutral[3] } : null]}
      >
        <View style={styles.who}>
          <Avatar name={name} uri={booking.customerPhotoUrl} size="4" decorative />
          <View style={styles.flex}>
            <Text weight="semibold" numberOfLines={1}>
              {name}
            </Text>
            <Text size="2" color="muted" numberOfLines={2}>
              {booking.seriesId ? `${service} · ${t("repeats")}` : service}
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.roles.neutral[8]} />
        </View>

        <View style={[styles.lines, { borderTopColor: colors.border }]}>
          <Line icon="calendar-outline">{when}</Line>
          {duration ? <Line icon="hourglass-outline">{duration}</Line> : null}
          {city ? <Line icon="location-outline">{city}</Line> : null}
        </View>

        {answers.length > 0 || notes ? (
          <View style={[styles.answers, { backgroundColor: colors.roles.primary[2] }]}>
            {answers.slice(0, ANSWER_PREVIEW).map((row) => (
              <Text key={row.key} size="2" numberOfLines={2}>
                {t("answerLine", { label: row.label, value: row.value })}
              </Text>
            ))}
            {answers.length > ANSWER_PREVIEW ? (
              <Text size="2" color="muted">
                {t("moreAnswers", { count: answers.length - ANSWER_PREVIEW })}
              </Text>
            ) : null}
            {notes ? (
              <Text size="2" color="muted" numberOfLines={2}>
                {t("notesPreview", { notes })}
              </Text>
            ) : null}
          </View>
        ) : null}

        {pastDate ? <Badge tone="warning" icon="calendar-outline">{pastDate}</Badge> : null}
        {total ? (
          <View style={[styles.total, { backgroundColor: colors.roles.primary[3] }]}>
            <Text size="3" weight="semibold" style={styles.flex}>
              {total.label}
            </Text>
            <Text size="5" weight="semibold" color="primary" style={styles.amount}>
              {total.value}
            </Text>
          </View>
        ) : null}
      </Pressable>

      <View style={[styles.actions, { borderTopColor: colors.border }]}>
        {pastDate ? (
          <Button variant="soft" onPress={() => onOpen(booking)} accessibilityHint={t("openHint")} style={styles.flex}>
            {t("review")}
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              color="neutral"
              onPress={() => onDecline(booking)}
              disabled={disabled || accepting}
              accessibilityHint={t("declineHint")}
              style={actionStyle}
            >
              {t("decline")}
            </Button>
            <Button
              onPress={() => onAccept(booking)}
              loading={accepting}
              disabled={disabled && !accepting}
              accessibilityHint={t("acceptHint")}
              style={actionStyle}
            >
              {t("accept")}
            </Button>
          </>
        )}
      </View>
    </View>
  );
});

export function RequestCardSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.body}>
        <View style={styles.who}>
          <Skeleton width={48} height={48} radius="full" />
          <View style={[styles.flex, styles.skeletonText]}>
            <Skeleton width="45%" height={18} />
            <Skeleton width="70%" height={14} />
          </View>
        </View>
        <Skeleton width="60%" height={14} />
        <Skeleton width="40%" height={14} />
        <Skeleton height={56} radius="medium" />
      </View>
      <View style={[styles.actions, { borderTopColor: colors.border }]}>
        <Skeleton height={48} radius="medium" style={styles.flex} />
        <Skeleton height={48} radius="medium" style={styles.flex} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.large, borderWidth: 1, overflow: "hidden" },
  raised: { boxShadow: CARD_SHADOW },
  body: { padding: SPACE["4"], gap: SPACE["3"] },
  who: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  flex: { flex: 1 },
  lines: { gap: SPACE["2"], paddingTop: SPACE["3"], borderTopWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"] },
  lineIcon: { marginTop: 2 },
  answers: { borderRadius: RADIUS.medium, padding: SPACE["3"], gap: SPACE["1"] },
  total: { borderRadius: RADIUS.medium, padding: SPACE["3"], flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: SPACE["2"] },
  amount: { maxWidth: "100%", textAlign: "right", fontVariant: ["tabular-nums"] },
  fullWidth: { flexBasis: "100%" },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACE["3"],
    paddingHorizontal: SPACE["4"],
    paddingVertical: SPACE["3"],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  skeletonText: { gap: SPACE["2"] },
});
