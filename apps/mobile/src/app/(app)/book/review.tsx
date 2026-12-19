import { SearchAddressNotice } from "@/features/booking/search-address-notice";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { buildAnswerDisplayRows } from "@welpco/api-client/services/service-questions-utils";
import { formatCad, formatOfferingCategoryLabel } from "@welpco/domain";
import { Banner, BottomBar, Button, Card, Divider, Heading, SPACE, Stat, Text, TextArea } from "@welpco/ui-native";
import { useCreateBooking } from "@/data/booking-create";
import { useCreateBookingSeries } from "@/data/booking-series";
import { hasCompleteAddress, useCustomerProfile } from "@/data/profile";
import { formatAddressLine } from "@/features/booking/address-form";
import { useBookingFlow } from "@/features/booking/booking-flow";
import { BookingStepScreen } from "@/features/booking/components/booking-step-screen";
import { PriceSummaryCard } from "@/features/booking/components/price-summary-card";
import { PromoField } from "@/features/booking/components/promo-field";
import { ReadinessSection } from "@/features/booking/components/readiness-section";
import { WelperMiniHeader } from "@/features/booking/components/welper-mini-header";
import { useCategoryDisplayName, useFormatDuration, useServiceQuestionCopy } from "@/features/booking/copy";
import { NOTES_MAX_LENGTH } from "@/features/booking/draft";
import { formatBookingDate, formatTimeRange, useDateLocale } from "@/features/booking/format";
import { buildCreateBookingPayload } from "@/features/booking/payload";
import { buildRepeatPayload, isRepeating } from "@/features/booking/repeat";
import { classifyCreateBookingError } from "@/features/booking/submit-errors";
import { cardBrandName, defaultCard } from "@/features/payments/card-format";
import { useAddCard } from "@/features/payments/use-add-card";
import { useLocale, useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { usePaymentMethods } from "@/payments/use-payments";

/** Step 3 — Review: visit, address and card, estimate, answers and notes, request. */
export default function ReviewStep() {
  const t = useTranslations("mobile.booking.review");
  const expiry = useTranslations("mobile.bookings.expiry");
  const tr = useTranslations("mobile.booking.repeat");
  const tn = useTranslations("dashboard.bookingNew");
  const tpay = useTranslations("mobile.payments");
  const locale = useLocale();
  const dateLocale = useDateLocale();
  const router = useRouter();
  const formatDuration = useFormatDuration();
  const displayName = useCategoryDisplayName();
  const copy = useServiceQuestionCopy();
  const handleGuard = useAccountGuardHandler();
  const errorMessage = useErrorMessage();
  const { draft, dispatch, welper, welperName, offering, categoryOptions, questionsQuery, durationMinutes, price, promo } =
    useBookingFlow();

  const profile = useCustomerProfile();
  const cards = usePaymentMethods();
  const { addCard, adding } = useAddCard();
  const createOnce = useCreateBooking();
  const createSeries = useCreateBookingSeries();

  const [submitError, setSubmitError] = useState<{ title: string; message?: string } | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [promoTried, setPromoTried] = useState(false);

  const address = profile.data?.address;
  const addressLine = hasCompleteAddress(address) ? formatAddressLine(address) : null;
  const card = defaultCard(cards.data);
  const cardLine = card
    ? t("cardValue", { brand: cardBrandName(card.brand, tpay("brandFallback")), last4: card.last4 ?? "" })
    : null;
  const needsDefaultCard = !card && (cards.data?.length ?? 0) > 0;
  const readinessLoading = profile.isLoading || cards.isLoading;
  const addressFailed = profile.isError && !profile.data;
  const cardFailed = cards.isError && !cards.data;

  const questions = useMemo(() => questionsQuery.data ?? [], [questionsQuery.data]);
  const payload = buildCreateBookingPayload(draft, questions, promo.active ?? null);
  const repeating = isRepeating(draft);
  const repeat = buildRepeatPayload(draft);
  const create = repeating ? createSeries : createOnce;
  const ready = !!addressLine && !!card && payload !== null && (!repeating || repeat !== null);
  const repeatSummary = repeat
    ? [
        tr(repeat.intervalWeeks === 2 ? "biweekly" : "weekly"),
        repeat.endDate
          ? tr("summaryUntil", { date: formatBookingDate(repeat.endDate, dateLocale) })
          : repeat.maxVisits
            ? tr("endsAfter", { count: repeat.maxVisits })
            : tr("endsOpen"),
      ].join(" · ")
    : null;

  const typeName = categoryOptions.find((c) => c.id === draft.categoryId)?.name;
  const typeLabel = typeName && (offering?.subcategories?.length ?? 0) > 0 ? displayName(typeName) : null;
  const answerRows = useMemo(
    () => buildAnswerDisplayRows(questions, draft.answers, { copy }),
    [copy, draft.answers, questions],
  );

  async function onCard() {
    setCardError(null);
    if (card || needsDefaultCard) {
      router.push("/account/payment-methods");
      return;
    }
    const result = await addCard();
    if (result.status === "failed") setCardError(result.message);
  }

  function onAddress() {
    setAddressError(null);
    router.push("/account/address");
  }

  async function onSubmit() {
    if (promo.unapplied) {
      setPromoTried(true);
      return;
    }
    if (!ready || !payload || !promo.canSubmit || create.isPending) return;
    setSubmitError(null);
    setAddressError(null);
    setCardError(null);
    try {
      const booking = repeat
        ? await createSeries.mutateAsync({ ...payload, ...repeat })
        : await createOnce.mutateAsync(payload);
      dispatch({ type: "submitted" });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // The success screen replaces the steps, so Back can't return to a sent
      // draft: pop the flow's stack to its first step, then swap that for success.
      router.dismissAll();
      router.replace({ pathname: "/book/success", params: { bookingId: booking.id, ...(repeat ? { repeat: "1" } : {}) } });
    } catch (error) {
      if (handleGuard(error)) return;
      const failure = classifyCreateBookingError(error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      switch (failure.kind) {
        case "accountGuard":
          return;
        case "paymentMethod": {
          setCardError(t("errors.paymentRequired"));
          const refreshed = await cards.refetch();
          if (!defaultCard(refreshed.data) && !(refreshed.data?.length ?? 0)) {
            const result = await addCard();
            if (result.status === "failed") setCardError(result.message);
          }
          return;
        }
        case "promo":
          promo.reject(error);
          return;
        case "address":
          setAddressError(t("errors.address"));
          void profile.refetch();
          return;
        case "slot": {
          const message =
            failure.reason === "unavailable"
              ? t("errors.slotUnavailable", { name: welperName })
              : failure.reason === "conflict"
                ? t("errors.slotConflict", { name: welperName })
                : (failure.message ?? t("errors.failed"));
          dispatch({ type: "slotRejected", message });
          router.back();
          return;
        }
        case "offline":
        case "rateLimited":
          setSubmitError({ title: errorMessage(error, t("errors.failed")) });
          return;
        case "other":
          setSubmitError({ title: t("errors.failed"), message: failure.message ?? undefined });
          return;
      }
    }
  }

  const readinessHint = ready || readinessLoading
    ? undefined
    : addressFailed || cardFailed ? t("checkFailed")
    : !addressLine && !card && !needsDefaultCard
      ? t("readinessHint")
      : !addressLine
        ? t("addressMissing")
        : !card
          ? t(needsDefaultCard ? "paymentNoDefault" : "paymentMissing")
          : t("checkDetails");

  const totalSummary =
    price?.total != null && price.durationMinutes != null
      ? t("totalSummary", { amount: formatCad(price.total, locale), duration: formatDuration(price.durationMinutes) })
      : undefined;

  return (
    <BookingStepScreen
      step={3}
      title={t("title")}
      footer={
        <BottomBar
          summary={
            ready && totalSummary && price ? (
              <View>
                <Text size="3" weight="semibold" color="primary" align="center">
                  {totalSummary}
                </Text>
                <Text size="2" color="muted" align="center">
                  {t("holdSummary", { amount: formatCad(price.holdAmount, locale) })}
                </Text>
              </View>
            ) : readinessHint
          }
        >
          <Button
            onPress={onSubmit}
            loading={create.isPending}
            disabled={!ready || promo.pending || readinessLoading}
            accessibilityHint={readinessHint}
          >
            {t("submit")}
          </Button>
        </BottomBar>
      }
    >
      {submitError ? <Banner tone="danger" title={submitError.title} message={submitError.message} /> : null}

      <Card style={styles.card}>
        <View style={styles.sectionHead}>
          <View style={styles.flex}>
            <WelperMiniHeader
              name={welperName}
              photoUrl={welper?.profilePhotoUrl}
              verified={welper?.verified}
              detail={offering ? formatOfferingCategoryLabel(offering, displayName, typeLabel) : undefined}
              bare
            />
          </View>
          <Button variant="ghost" size="2" onPress={() => router.dismiss(2)} accessibilityLabel={t("editService")}>
            {t("edit")}
          </Button>
        </View>
        <Divider />
        <View style={styles.sectionHead}>
          <View style={styles.flex}>
            <Text weight="semibold">{formatBookingDate(draft.date, dateLocale)}</Text>
            {draft.startTime && draft.endTime ? (
              <Text size="2" color="muted">
                {[formatTimeRange(draft.startTime, draft.endTime, dateLocale),
                  durationMinutes !== null && formatDuration(durationMinutes)].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
          <Button variant="ghost" size="2" onPress={() => router.back()} accessibilityLabel={t("editWhen")}>
            {t("edit")}
          </Button>
        </View>
        {repeatSummary ? <Stat layout="inline" label={tr("summaryLabel")} value={repeatSummary} /> : null}
      </Card>

      <SearchAddressNotice postalCode={draft.search?.postalCode} />
      <ReadinessSection
        loading={readinessLoading}
        addressLine={addressLine}
        cardLine={cardLine}
        needsDefaultCard={needsDefaultCard}
        addingCard={adding}
        retryAddress={addressFailed ? () => void profile.refetch() : undefined}
        retryCard={cardFailed ? () => void cards.refetch() : undefined}
        addressError={addressError}
        cardError={cardError}
        onAddress={onAddress}
        onCard={() => void onCard()}
      />

      {price ? <PriceSummaryCard price={price} /> : null}

      <PromoField promo={promo} disabled={create.isPending} unappliedError={promoTried} />
      {repeating && promo.active ? (
        <Text size="2" color="muted">
          {tr("notePromo")}
        </Text>
      ) : null}

      {answerRows.length > 0 ? (
        <Card style={styles.card}>
          <View style={styles.sectionHead}>
            <Heading size="4">{t("answersTitle")}</Heading>
            <Button variant="ghost" size="2" onPress={() => router.dismiss(2)} accessibilityLabel={t("editAnswers")}>
              {t("edit")}
            </Button>
          </View>
          {answerRows.map((row) => (
            <Stat key={row.key} layout="inline" label={row.label} value={row.displayValue} />
          ))}
        </Card>
      ) : null}

      <TextArea
        label={t("notesLabel", { name: welperName })}
        helper={t("notesHelper")}
        value={draft.notes}
        onChangeText={(notes) => dispatch({ type: "setNotes", notes })}
        placeholder={tn("notesPlaceholder")}
        maxLength={NOTES_MAX_LENGTH}
        counter={t("notesCounter", { count: draft.notes.length, max: NOTES_MAX_LENGTH })}
        lines={4}
      />

      <View style={styles.policy}>
        <Text size="2" weight="medium" color="muted">
          {t("policyTitle")}
        </Text>
        {!repeating && <Text size="1" color="muted">{expiry("policy")}</Text>}
        <Text size="1" color="muted">
          {t("cancellation")}
        </Text>
      </View>
    </BookingStepScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: SPACE["3"] },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] },
  policy: { gap: SPACE["1"], paddingBottom: SPACE["2"] },
});
