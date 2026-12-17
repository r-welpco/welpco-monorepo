import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { visitLabel, useDateLocale } from "@/features/booking/format";
import { bookingSearch, type BookingSearch, formatCad, formatOfferingCategoryLabel } from "@welpco/domain";
import {
  Banner,
  BottomBar,
  Button,
  ChoiceCard,
  ChoiceGroup,
  EmptyState,
  FORM_SPACING,
  Heading,
  Screen,
  Select,
  Skeleton,
  SPACE,
  Text,
} from "@welpco/ui-native";
import { useBookingFlow } from "@/features/booking/booking-flow";
import { BookingStepScreen } from "@/features/booking/components/booking-step-screen";
import { QuestionField } from "@/features/booking/components/question-field";
import { WelperMiniHeader } from "@/features/booking/components/welper-mini-header";
import { useCategoryDisplayName, useServiceQuestionCopy } from "@/features/booking/copy";
import {
  hasServiceStepErrors,
  validateServiceStep,
  visibleQuestions,
  type AnswerIssue,
} from "@/features/booking/service-step";
import { useLocale, useTranslations } from "@/i18n";

/** Up to this many services show as cards; longer lists use a picker. */
const MAX_OFFERING_CARDS = 4;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value || undefined;
}

/** Step 1 — Service: offering, service type and the service's questions. */
export default function ServiceStep() {
  const t = useTranslations("mobile.booking.service");
  const tf = useTranslations("mobile.booking.flow");
  const tn = useTranslations("dashboard.bookingNew");
  const locale = useLocale();
  const router = useRouter();
  const params = useLocalSearchParams<BookingSearch & { welperId?: string; offeringId?: string; typeId?: string }>();
  const { date, startTime, endTime, postalCode } = params;
  const welperId = firstParam(params.welperId);
  const dateLocale = useDateLocale();
  const typeId = firstParam(params.typeId);
  const offeringParam = firstParam(params.offeringId);
  const { draft, dispatch, welperQuery, welper, welperName, offering, categoryOptions, questionsQuery, close } =
    useBookingFlow();
  const displayName = useCategoryDisplayName();
  const copy = useServiceQuestionCopy();
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (welperId) dispatch({
      type: "start", welperId, typeId, offeringId: offeringParam ?? null,
      search: bookingSearch({ date, startTime, endTime, postalCode }),
    });
  }, [dispatch, offeringParam, typeId, welperId, date, startTime, endTime, postalCode]);

  const offeringOptions = useMemo(
    () =>
      (welper?.serviceOfferings ?? []).map((o) => ({
        value: o.id,
        label: formatOfferingCategoryLabel(o, displayName),
        description: tf("ratePerHour", { rate: formatCad(o.hourlyRate, locale) }),
      })),
    [displayName, locale, tf, welper?.serviceOfferings],
  );
  const typeOptions = useMemo(
    () => categoryOptions.map((c) => ({ value: c.id, label: displayName(c.name) })),
    [categoryOptions, displayName],
  );

  const questions = visibleQuestions(questionsQuery.data, draft.answers);
  const errors = validateServiceStep({
    offeringId: draft.offeringId,
    categoryId: draft.categoryId,
    questions: questionsQuery.data ?? [],
    answers: draft.answers,
  });

  const issueText = (sqId: string, issue: AnswerIssue | undefined) => {
    if (!showErrors || !issue) return null;
    const rules = questions.find((q) => q.question.id === sqId)?.question.validationRules;
    if (issue === "min") return t("errors.min", { min: rules?.min ?? 0 });
    if (issue === "max") return t("errors.max", { max: rules?.max ?? 0 });
    return t(`errors.${issue}`);
  };

  const singleService = offeringOptions.length === 1 && !!offering;
  const onlyType = offering?.subcategories?.length === 1 ? typeOptions[0]?.label : null;
  const serviceDetail = offering ? formatOfferingCategoryLabel(offering, displayName, onlyType) : null;
  const questionsBlocked = !!draft.categoryId && (questionsQuery.isPending || questionsQuery.isError);

  function onContinue() {
    if (questionsBlocked) return;
    if (hasServiceStepErrors(errors)) {
      setShowErrors(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    setShowErrors(false);
    router.push("/book/when");
  }

  if (!welperId) {
    return (
      <Screen centered>
        <EmptyState icon="person-outline" title={tf("noWelper")} actionLabel={tf("close")} onAction={close} />
      </Screen>
    );
  }

  const loading = welperQuery.isPending || draft.welperId !== welperId;

  return (
    <BookingStepScreen
      step={1}
      title={t("title")}
      subtitle={!singleService && welperName ? t("subtitle", { name: welperName }) : undefined}
      footer={
        <BottomBar
          summary={
            !singleService && offering && serviceDetail
              ? t("summary", { service: serviceDetail, rate: formatCad(offering.hourlyRate, locale) })
              : undefined
          }
        >
          <Button onPress={onContinue} disabled={loading || !welper} loading={!!draft.categoryId && questionsQuery.isPending}>
            {tf("continue")}
          </Button>
        </BottomBar>
      }
    >
      {draft.date ? <Text color="primary" weight="semibold">{visitLabel(draft, dateLocale)}</Text> : null}
      {welperQuery.isError && !welper ? (
        <Banner
          tone="danger"
          title={tf("welperLoadFailed")}
          actionLabel={tf("retry")}
          onAction={() => void welperQuery.refetch()}
        />
      ) : (
        <WelperMiniHeader
          loading={loading}
          name={welperName}
          photoUrl={welper?.profilePhotoUrl}
          verified={welper?.verified}
          detail={singleService && serviceDetail
            ? t("summary", { service: serviceDetail, rate: formatCad(offering.hourlyRate, locale) })
            : serviceDetail || undefined}
        />
      )}

      {loading ? (
        <View style={styles.fields}>
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : welper && offeringOptions.length === 0 ? (
        <EmptyState icon="briefcase-outline" title={t("noOfferings")} compact />
      ) : welper ? (
        <View style={styles.fields}>
          {singleService ? null : offeringOptions.length <= MAX_OFFERING_CARDS ? (
            <View style={styles.choices}>
              <Text size="2" weight="semibold">
                {t("offeringLabel")}
              </Text>
              <ChoiceGroup
                accessibilityLabel={t("offeringLabel")}
                error={showErrors && errors.offering ? t("errors.offeringRequired") : null}
              >
                {offeringOptions.map((option) => (
                  <ChoiceCard
                    key={option.value}
                    title={option.label}
                    value={option.description}
                    selected={draft.offeringId === option.value}
                    onPress={() => dispatch({ type: "selectOffering", offeringId: option.value })}
                  />
                ))}
              </ChoiceGroup>
            </View>
          ) : (
            <Select
              label={t("offeringLabel")}
              required
              value={draft.offeringId}
              onChange={(offeringId) => dispatch({ type: "selectOffering", offeringId })}
              options={offeringOptions}
              placeholder={t("offeringPlaceholder")}
              closeLabel={tf("close")}
              error={showErrors && errors.offering ? t("errors.offeringRequired") : null}
            />
          )}

          {offering && (offering.subcategories?.length ?? 0) > 1 ? (
            <Select
              label={t("serviceTypeLabel")}
              required
              value={draft.categoryId}
              onChange={(categoryId) => dispatch({ type: "selectCategory", categoryId })}
              options={typeOptions}
              placeholder={t("serviceTypePlaceholder")}
              closeLabel={tf("close")}
              error={showErrors && errors.category ? t("errors.serviceTypeRequired") : null}
            />
          ) : null}
        </View>
      ) : null}

      {offering && (offering.subcategories?.length ?? 0) > 1 && !draft.categoryId ? (
        <Text color="muted">{t("chooseServiceType")}</Text>
      ) : null}

      {draft.categoryId ? (
        <View style={styles.section}>
          <View style={styles.sectionTitle}>
            <Heading size="5">{t("detailsTitle")}</Heading>
            {welperName ? (
              <Text size="2" color="muted">
                {t("detailsHelp", { name: welperName })}
              </Text>
            ) : null}
          </View>

          {questionsQuery.isPending ? (
            <View style={styles.fields}>
              <Skeleton height={48} />
              <Skeleton height={48} />
              <Skeleton height={48} />
            </View>
          ) : questionsQuery.isError ? (
            <Banner
              tone="danger"
              title={tn("questionsLoadFailed")}
              actionLabel={tf("retry")}
              onAction={() => void questionsQuery.refetch()}
            />
          ) : questions.length === 0 ? (
            <Text color="muted">{t("noQuestions")}</Text>
          ) : (
            <View style={styles.fields}>
              {showErrors && hasServiceStepErrors(errors) ? (
                <Banner tone="danger" title={t("fixErrors")} />
              ) : null}
              {questions.map((sq) => (
                <QuestionField
                  key={sq.id}
                  sq={{ ...sq, question: copy.translateQuestion(sq.question) }}
                  value={draft.answers[sq.question.id]}
                  onChange={(value) => dispatch({ type: "setAnswer", questionId: sq.question.id, value })}
                  error={issueText(sq.question.id, errors.answers[sq.question.id])}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}
    </BookingStepScreen>
  );
}

const styles = StyleSheet.create({
  fields: { gap: FORM_SPACING.fieldGap + SPACE["1"] },
  choices: { gap: FORM_SPACING.labelGap + SPACE["1"] },
  section: { gap: SPACE["4"], marginTop: SPACE["2"] },
  sectionTitle: { gap: SPACE["1"] },
  label: { marginBottom: FORM_SPACING.labelGap },
});
