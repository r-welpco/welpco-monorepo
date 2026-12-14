import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { uploadReceiptEvidence } from "@welpco/api-client/services/receipt-evidence-upload-service";
import type { NativeUpload } from "@welpco/api-client/services/upload-service";
import { parseDateOnly } from "@welpco/domain";
import {
  BottomBar,
  Button,
  Callout,
  confirmAction,
  DateField,
  Divider,
  EmptyState,
  Heading,
  IconButton,
  CARD_SHADOW,
  RADIUS,
  Screen,
  Skeleton,
  SkeletonText,
  SPACE,
  Stat,
  Text,
  TextArea,
  TimeField,
  useTheme,
  useToast,
} from "@welpco/ui-native";
import { jobKeys, useJob, useReceiptDraft, useSubmitReceipt, type ReceiptTimes } from "@/data/jobs";
import { deviceTimeZone, timeZoneLabel, zonedStartMs } from "@/features/bookings/schedule";
import { classifyReceiptError, type ReceiptErrorKind } from "@/features/jobs/errors";
import {
  BILLING_EARLY_START_MINUTES,
  BILLING_FUTURE_GRACE_MINUTES,
  BILLING_LATE_END_MINUTES,
  buildReceiptPayload,
  EMPTY_FINISH_FORM,
  extraOverHoldCents,
  initialFinishForm,
  previewParams,
  RECEIPT_NOTES_MAX,
  validateFinishForm,
  withStart,
  type FinishError,
  type FinishForm,
} from "@/features/jobs/finish-form";
import { jobSummary, useJobFormat } from "@/features/jobs/use-job-format";
import { useDebouncedValue, useNow } from "@/features/jobs/use-now";
import { EvidencePhotos } from "@/features/dispute/evidence-photos";
import { evidencePayload, hasFailedUploads, hasPendingUploads, MAX_EVIDENCE } from "@/features/dispute/evidence-queue";
import { useEvidence } from "@/features/dispute/use-evidence";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

const MINUTE = 60_000;

function timesKey(times: ReceiptTimes | null): string | null {
  return times ? `${times.billingCheckInAt}|${times.billingCheckOutAt}` : null;
}

function timesFromKey(key: string | null): ReceiptTimes | null {
  if (!key) return null;
  const [billingCheckInAt, billingCheckOutAt] = key.split("|");
  return { billingCheckInAt, billingCheckOutAt };
}

/**
 * Finish job (W-D3): confirm the time worked, see the live total against the
 * original hold, add notes, and complete. Submitting the receipt completes
 * the booking and charges the customer.
 */
export default function FinishJobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookingId = id ?? "";
  const t = useTranslations("mobile.jobs.finish");
  const tWeb = useTranslations("dashboard.bookingsDetail");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, scheme } = useTheme();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const format = useJobFormat();

  const job = useJob(bookingId);
  const booking = job.data;
  const zone = booking?.timezoneName ?? null;
  const inProgress = booking?.status === "in_progress";
  const [form, setForm] = useState<FinishForm>(EMPTY_FINISH_FORM);
  const [seeded, setSeeded] = useState(false);
  const [notes, setNotes] = useState("");
  const [serverError, setServerError] = useState<ReceiptErrorKind | null>(null);
  // After completing, keep the form on screen while the modal closes (the
  // refetched draft would otherwise swap in the "already confirmed" state).
  const [submitted, setSubmitted] = useState(false);
  const now = useNow(30_000, !submitted);

  const suggestion = useReceiptDraft(bookingId, null, !!booking && !submitted);
  const submit = useSubmitReceipt(bookingId);
  const uploadEvidence = useCallback(
    (file: NativeUpload) => uploadReceiptEvidence(bookingId, file),
    [bookingId],
  );
  const evidence = useEvidence(uploadEvidence);
  const photosBusy = hasPendingUploads(evidence.items);
  const photosFailed = hasFailedUploads(evidence.items);

  const validation = useMemo(
    () => (booking ? validateFinishForm(form, booking, now) : null),
    [booking, form, now],
  );
  const paramsKey = validation ? timesKey(previewParams(validation)) : null;
  const debouncedKey = useDebouncedValue(paramsKey, 300);
  const preview = useReceiptDraft(bookingId, timesFromKey(debouncedKey), seeded && !!debouncedKey && !submitted);

  // Prefill once from the BFF's suggestion (check-in → now), snapped to 15 minutes.
  useEffect(() => {
    if (seeded || !booking || !suggestion.data || suggestion.data.confirmedReceipt) return;
    const initial = initialFinishForm(suggestion.data, booking);
    setForm(initial);
    setSeeded(true);
    // The suggestion already priced this window: seed the preview so the total shows at once.
    const times = previewParams(validateFinishForm(initial, booking));
    if (times && timesKey(times) === timesKey({
      billingCheckInAt: new Date(suggestion.data.suggestedBillingCheckInAt).toISOString(),
      billingCheckOutAt: new Date(suggestion.data.suggestedBillingCheckOutAt).toISOString(),
    })) {
      queryClient.setQueryData(jobKeys.receiptDraft(bookingId, times), suggestion.data);
    }
  }, [booking, bookingId, queryClient, seeded, suggestion.data, zone]);

  const close = () => (router.canGoBack() ? router.back() : router.navigate({ pathname: "/jobs/[id]", params: { id: bookingId } }));
  const header = (
    <View style={styles.topBar}>
      <Heading size="5" style={styles.title} numberOfLines={1}>
        {t("title")}
      </Heading>
      <IconButton icon="close" variant="surface" accessibilityLabel={t("close")} onPress={close} />
    </View>
  );

  // States that replace the form.
  if (!submitted) {
    if (booking && !inProgress && !booking.serviceReceipt) {
      return (
        <Screen header={header}>
          <EmptyState icon="time-outline" title={t("notInProgressTitle")} message={t("notInProgressMessage")} actionLabel={t("close")} onAction={close} />
        </Screen>
      );
    }
    if (booking?.serviceReceipt || suggestion.data?.confirmedReceipt) {
      return (
        <Screen header={header}>
          <EmptyState
            icon="checkmark-circle-outline"
            color="success"
            title={t("alreadyDoneTitle")}
            message={tWeb("customer.receiptAlreadyConfirmed")}
            actionLabel={t("close")}
            onAction={close}
          />
        </Screen>
      );
    }
    if (suggestion.isError || job.isError) {
      return (
        <Screen header={header}>
          <EmptyState
            icon="cloud-offline-outline"
            color="danger"
            title={t("loadError")}
            message={errorMessage(suggestion.error ?? job.error, tWeb("receiptDraftLoadFailed"))}
            actionLabel={tShell("retry")}
            onAction={() => {
              void job.refetch();
              void suggestion.refetch();
            }}
          />
        </Screen>
      );
    }
  }

  if (!booking || !seeded || !validation) {
    return (
      <Screen header={header}>
        <View style={styles.loading} accessibilityState={{ busy: true }} accessibilityLabel={t("loading")}>
          <SkeletonText lines={2} />
          <Skeleton height={64} radius="large" />
          <Skeleton height={64} radius="large" />
          <Skeleton height={120} radius="large" />
        </View>
      </Screen>
    );
  }

  const billing = validation.window;
  const settling = paramsKey !== debouncedKey || preview.isFetching;
  const draft = preview.data ?? suggestion.data;
  const previewError = preview.isError && !settling ? classifyReceiptError(preview.error) : null;
  const totalCents = !validation.error && !settling && !preview.isError && preview.data ? preview.data.computedTotalCents : null;
  const holdCents = draft?.authorizedHoldCents ?? null;
  const extraCents = totalCents !== null ? extraOverHoldCents(totalCents, holdCents) : 0;
  const discountCents = totalCents !== null && preview.data?.discountCents ? preview.data.discountCents : 0;
  const payload = buildReceiptPayload(validation, notes);

  // Field errors: local validation first, then what the BFF said about this window.
  const shownError: FinishError | null =
    validation.error ?? (previewError && previewError !== "generic" && previewError !== "notInProgress" ? previewError : null) ?? (serverError && serverError !== "generic" && serverError !== "notInProgress" ? serverError : null);
  const errorField = validation.error ? validation.field : shownError === "checkInTooEarly" || shownError === "grid" ? "start" : "end";
  const scheduledStart = zonedStartMs(booking.scheduledDate, booking.scheduledStartTime, zone);
  const scheduledEnd = zonedStartMs(booking.scheduledDate, booking.scheduledEndTime, zone);
  const errorText = (error: FinishError | null): string | null => {
    switch (error) {
      case null:
        return null;
      case "checkInTooEarly":
        return scheduledStart !== null
          ? t("errors.checkInTooEarly", { time: format.at(scheduledStart - BILLING_EARLY_START_MINUTES * MINUTE, zone, now) })
          : t("errors.checkInTooEarlyGeneric");
      case "checkOutTooLate":
        return scheduledEnd !== null
          ? t("errors.checkOutTooLate", { time: format.at(scheduledEnd + BILLING_LATE_END_MINUTES * MINUTE, zone, now) })
          : t("errors.checkOutTooLateGeneric");
      case "checkOutFuture":
        return t("errors.checkOutFuture", { time: format.at(now + BILLING_FUTURE_GRACE_MINUTES * MINUTE, zone, now) });
      default:
        return t(`errors.${error}`);
    }
  };
  const message = errorText(shownError);
  const fieldError = (field: keyof FinishForm) => (shownError && errorField === field ? message : null);

  const scheduledDay = parseDateOnly(booking.scheduledDate);
  const minimumDate = scheduledDay
    ? new Date(scheduledDay.getFullYear(), scheduledDay.getMonth(), scheduledDay.getDate() - 1)
    : undefined;
  const zoneDiffers = !!zone && zone !== deviceTimeZone();
  const amount = totalCents !== null ? format.moneyCents(totalCents) : null;
  const summary = jobSummary(booking, format);

  const update = (next: FinishForm) => {
    setServerError(null);
    setForm(next);
  };

  async function handleSubmit() {
    if (!payload || amount === null) return;
    const ok = await confirmAction({
      title: t("confirmTitle"),
      message: [summary, t("confirmMessage", { amount })].join("\n\n"),
      confirmLabel: t("confirm"),
      cancelLabel: t("notYet"),
    });
    if (!ok) return;
    try {
      const evidenceKeys = evidencePayload(evidence.items).map((file) => file.key);
      const result = await submit.mutateAsync(evidenceKeys.length ? { ...payload, evidenceKeys } : payload);
      setSubmitted(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (result.deltaPayment?.requiresAction) {
        toast.show({ message: t("doneExtraApproval"), tone: "info", icon: "information-circle", duration: 8000 });
      } else {
        toast.show({ message: t("done"), tone: "success", icon: "checkmark-circle" });
      }
      close();
    } catch (error) {
      if (handleGuard(error)) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const kind = classifyReceiptError(error);
      if (kind === "notInProgress") {
        toast.show({ message: t("notInProgressMessage"), tone: "warning" });
        void job.refetch();
      } else if (kind !== "generic") {
        setServerError(kind);
      } else {
        toast.show({ message: errorMessage(error, tWeb("receiptFailed")), tone: "danger" });
      }
    }
  }

  return (
    <Screen
      header={header}
      footer={
        <BottomBar
          summary={
            photosBusy
              ? t("waitingForUploads")
              : photosFailed
                ? t("fixFailedUploads")
                : billing && !validation.error
                  ? t("billedSummary", { duration: format.duration(billing.minutes) })
                  : undefined
          }
        >
          <Button
            onPress={handleSubmit}
            loading={submit.isPending}
            disabled={!payload || amount === null || submitted || !!shownError || photosBusy || photosFailed}
          >
            {amount ? t("submitWithTotal", { amount }) : t("submit")}
          </Button>
        </BottomBar>
      }
    >
      <Text color="muted">{t("intro", { service: format.serviceName(booking) })}</Text>

      <View style={styles.section}>
        <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.sectionHeader}>
          {t("timeHeader")}
        </Text>
        <DateField
          label={t("dateLabel")}
          value={form.date}
          onChange={(date) => update({ ...form, date })}
          placeholder={t("datePlaceholder")}
          locale={format.intlLocale}
          doneLabel={tShell("done")}
          minimumDate={minimumDate}
          maximumDate={new Date(now)}
          error={fieldError("date")}
        />
        <View style={styles.times}>
          <View style={styles.flex}>
            <TimeField
              label={t("startLabel")}
              value={form.start}
              onChange={(start) => update(withStart(form, start, zone))}
              placeholder={t("timePlaceholder")}
              locale={format.intlLocale}
              doneLabel={tShell("done")}
              minuteInterval={15}
              error={fieldError("start")}
            />
          </View>
          <View style={styles.flex}>
            <TimeField
              label={t("endLabel")}
              value={form.end}
              onChange={(end) => update({ ...form, end })}
              placeholder={t("timePlaceholder")}
              locale={format.intlLocale}
              doneLabel={tShell("done")}
              minuteInterval={15}
              helper={billing?.overnight && !fieldError("end") ? t("nextDay") : undefined}
              error={fieldError("end")}
            />
          </View>
        </View>
        <Text size="2" color="muted" style={styles.sectionHeader}>
          {[t("rulesHint"), zoneDiffers ? t("timeZoneNote", { zone: timeZoneLabel(zone, format.intlLocale) ?? zone }) : null]
            .filter(Boolean)
            .join(" ")}
        </Text>
      </View>

      <View
        style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }, scheme === "light" ? styles.raised : null]}
        accessibilityLiveRegion="polite"
      >
        <Stat
          layout="inline"
          label={t("billedTime")}
          value={billing && !validation.error ? format.duration(billing.minutes) : "—"}
        />
        {discountCents > 0 ? (
          <Stat layout="inline" label={t("promoDiscount")} value={`−${format.moneyCents(discountCents)}`} />
        ) : null}
        <Divider />
        {amount ? (
          <Stat layout="inline" emphasis label={t("total")} value={amount} />
        ) : (
          <View style={styles.totalRow} accessible accessibilityLabel={t("totalLoading")}>
            <Text weight="medium" style={styles.flex}>
              {t("total")}
            </Text>
            {shownError || previewError ? (
              <Text color="muted">—</Text>
            ) : (
              <Skeleton width={88} height={22} />
            )}
          </View>
        )}
        {holdCents ? (
          <Text size="2" color="muted">
            {tWeb("receiptOriginalHold", { amount: format.moneyCents(holdCents) })}
          </Text>
        ) : null}
      </View>

      {previewError === "generic" ? <Callout tone="danger">{tWeb("receiptDraftLoadFailed")}</Callout> : null}
      {extraCents > 0 ? (
        <Callout tone="info" title={t("overHoldTitle")}>
          {t("overHold", { amount: format.moneyCents(extraCents) })}
        </Callout>
      ) : null}

      <EvidencePhotos
        title={t("photosTitle")}
        description={t("photosDescription", { max: MAX_EVIDENCE })}
        items={evidence.items}
        onAdd={evidence.add}
        onRemove={evidence.remove}
        onRetry={evidence.retry}
      />

      <TextArea
        label={tWeb("receiptNotes")}
        helper={t("notesHelper")}
        placeholder={t("notesPlaceholder")}
        value={notes}
        onChangeText={setNotes}
        maxLength={RECEIPT_NOTES_MAX}
        counter={t("notesCounter", { count: notes.length, max: RECEIPT_NOTES_MAX })}
        lines={4}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], paddingVertical: SPACE["2"] },
  title: { flex: 1 },
  loading: { gap: SPACE["4"] },
  section: { gap: SPACE["3"] },
  sectionHeader: { paddingHorizontal: SPACE["1"] },
  times: { flexDirection: "row", gap: SPACE["3"] },
  flex: { flex: 1 },
  box: { borderRadius: RADIUS.large, borderWidth: 1, padding: SPACE["4"], gap: SPACE["3"] },
  raised: { boxShadow: CARD_SHADOW },
  totalRow: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
});
