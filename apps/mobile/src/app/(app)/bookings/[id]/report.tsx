import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  BottomBar,
  Button,
  Callout,
  confirmAction,
  EmptyState,
  Heading,
  IconButton,
  PhotoAddTile,
  PhotoTile,
  Screen,
  Skeleton,
  SPACE,
  Text,
  TextArea,
  TextField,
  useToast,
} from "@welpco/ui-native";
import { DISPUTE_DESCRIPTION_MAX, DISPUTE_SUBJECT_MAX } from "@welpco/validation";
import { canReportDisputeForBooking } from "@welpco/domain";
import { canHaveDispute, useBooking, useBookingDispute, useCreateDispute } from "@/data/bookings";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { CategoryOption } from "@/features/dispute/category-option";
import {
  DISPUTE_CATEGORIES,
  EMPTY_DISPUTE_DRAFT,
  isDraftDirty,
  submitBlocker,
  validateDisputeDraft,
  type DisputeDraft,
  type DisputeField,
} from "@/features/dispute/dispute-form";
import { MAX_EVIDENCE } from "@/features/dispute/evidence-queue";
import { canFileNewDispute } from "@/features/dispute/status";
import { useEvidence } from "@/features/dispute/use-evidence";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

/** Report a problem (modal): category, summary, details and up to 5 photos, uploaded as they're added. */
export default function ReportProblemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookingId = id ?? "";
  const t = useTranslations("mobile.dispute");
  const tPhotos = useTranslations("mobile.dispute.photos");
  const tForm = useTranslations("dashboard.bookingsDetail.disputeForm");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const format = useBookingFormat();
  const bookingQuery = useBooking(bookingId);
  // List data can seed the query; the report window needs the full detail.
  const booking = bookingQuery.isPlaceholderData ? undefined : bookingQuery.data;
  const existing = useBookingDispute(bookingId, canHaveDispute(booking?.status));
  const create = useCreateDispute(bookingId);
  const evidence = useEvidence();

  const [draft, setDraft] = useState<DisputeDraft>(EMPTY_DISPUTE_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<DisputeField, string>>>({});
  const dirty = isDraftDirty(draft, evidence.items);
  const blocker = submitBlocker(evidence.items);

  const update = <K extends keyof DisputeDraft>(field: K, value: DisputeDraft[K]) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  async function close() {
    if (dirty && !create.isPending) {
      const discard = await confirmAction({
        title: t("discardTitle"),
        message: t("discardMessage"),
        confirmLabel: t("discard"),
        cancelLabel: t("keepEditing"),
        destructive: true,
      });
      if (!discard) return;
    }
    router.back();
  }

  async function handleSubmit() {
    if (create.isPending || blocker) return;
    const result = validateDisputeDraft(draft, evidence.items, {
      subjectMin: tForm.raw("validation.subjectMin") as string,
      subjectMax: tForm.raw("validation.subjectMax") as string,
      descriptionMax: tForm.raw("validation.descriptionMax") as string,
      categoryRequired: t("categoryRequired"),
    });
    if (!result.ok) {
      setErrors(result.errors);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    try {
      await create.mutateAsync(result.params);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.show({ message: t("sent"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (error) {
      if (handleGuard(error)) return;
      toast.show({ message: errorMessage(error, t("failed")), tone: "danger" });
    }
  }

  const header = (
    <View style={styles.topBar}>
      <Heading size="5" style={styles.title} numberOfLines={1}>
        {t("title")}
      </Heading>
      <IconButton icon="close" accessibilityLabel={t("close")} onPress={() => void close()} />
    </View>
  );

  // Swipe-to-dismiss would drop the draft silently; the close button asks first.
  const screenOptions = <Stack.Screen options={{ gestureEnabled: !dirty }} />;

  if (!booking || (canHaveDispute(booking.status) && existing.isPending)) {
    return (
      <Screen header={header}>
        {screenOptions}
        <View style={styles.skeleton}>
          <Skeleton height={20} width="80%" />
          <Skeleton height={72} radius="large" />
          <Skeleton height={72} radius="large" />
          <Skeleton height={72} radius="large" />
        </View>
      </Screen>
    );
  }

  const allowed = canHaveDispute(booking.status) && canReportDisputeForBooking(booking);
  if (!allowed || !canFileNewDispute(existing.data)) {
    return (
      <Screen header={header}>
        {screenOptions}
        <EmptyState
          icon="flag-outline"
          title={allowed ? t("alreadyReported") : t("notAllowed")}
          actionLabel={t("close")}
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const count = evidence.items.length;
  const descriptionLeft = DISPUTE_DESCRIPTION_MAX - draft.description.length;

  return (
    <Screen
      header={header}
      footer={
        <BottomBar
          summary={
            blocker ? (
              <Text size="2" color="muted" align="center" accessibilityLiveRegion="polite">
                {blocker === "uploading" ? t("waitingForUploads") : t("fixFailedUploads")}
              </Text>
            ) : undefined
          }
        >
          <Button onPress={handleSubmit} loading={create.isPending} disabled={!!blocker}>
            {t("submit")}
          </Button>
        </BottomBar>
      }
    >
      {screenOptions}
      <Text color="muted">{t("intro", { service: format.serviceName(booking) })}</Text>

      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={t("categoryLabel")}>
        <Text weight="medium" accessibilityRole="header">
          {t("categoryLabel")}
        </Text>
        {DISPUTE_CATEGORIES.map((category) => (
          <CategoryOption
            key={category}
            category={category}
            title={t(`categories.${category}.title`)}
            description={t(`categories.${category}.description`)}
            selected={draft.category === category}
            onPress={() => update("category", category)}
          />
        ))}
        {errors.category ? (
          <Text size="2" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {errors.category}
          </Text>
        ) : null}
      </View>

      {draft.category === "safety" ? (
        <Callout tone="danger" title={tForm("safetyBold")}>
          {tForm("safetyRest")}
        </Callout>
      ) : null}

      <TextField
        label={tForm("subjectLabel")}
        required
        value={draft.subject}
        onChangeText={(v) => update("subject", v)}
        placeholder={tForm("subjectPlaceholder")}
        helper={t("subjectHelper")}
        error={errors.subject}
        maxLength={DISPUTE_SUBJECT_MAX}
        returnKeyType="next"
      />

      <TextArea
        label={tForm("descriptionLabel")}
        value={draft.description}
        onChangeText={(v) => update("description", v)}
        placeholder={tForm("descriptionPlaceholder")}
        helper={t("descriptionHelper")}
        counter={t("charactersLeft", { count: descriptionLeft })}
        error={errors.description}
        maxLength={DISPUTE_DESCRIPTION_MAX}
        lines={6}
      />

      <View style={styles.group}>
        <Text weight="medium" accessibilityRole="header">
          {tPhotos("title")}
        </Text>
        <Text size="2" color="muted">
          {tPhotos("description", { max: MAX_EVIDENCE })}
        </Text>
        <View style={styles.photos}>
          {evidence.items.map((item, index) => (
            <PhotoTile
              key={item.id}
              uri={item.uri}
              status={item.status === "error" ? "error" : item.status === "uploaded" ? "idle" : "uploading"}
              accessibilityLabel={
                item.status === "uploaded" || item.status === "error"
                  ? tPhotos("photoLabel", { index: index + 1, count })
                  : tPhotos("uploadingLabel", { index: index + 1, count })
              }
              onRemove={() => evidence.remove(item.id)}
              removeLabel={tPhotos("remove", { index: index + 1 })}
              onRetry={() => evidence.retry(item.id)}
              retryLabel={item.status === "error" ? tPhotos("retry") : undefined}
            />
          ))}
          {count < MAX_EVIDENCE ? (
            <PhotoAddTile
              label={count === 0 ? tPhotos("add") : tPhotos("addCount", { count, max: MAX_EVIDENCE })}
              onPress={evidence.add}
            />
          ) : null}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], paddingVertical: SPACE["2"] },
  title: { flex: 1 },
  skeleton: { gap: SPACE["4"] },
  group: { gap: SPACE["3"] },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["3"] },
});
