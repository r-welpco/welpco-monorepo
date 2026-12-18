import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { usePreventRemove, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  BottomBar,
  Button,
  Callout,
  confirmAction,
  Heading,
  IconButton,
  Screen,
  SectionHeader,
  Skeleton,
  SPACE,
  Text,
  useToast,
} from "@welpco/ui-native";
import { useAvailability, useSaveAvailability } from "@/data/welper";
import { weekdayNames } from "@/features/welper/format";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { CopySheet } from "./copy-sheet";
import { DayCard } from "./day-card";
import { DaysOffSection } from "./days-off-section";
import { draftToApi, emptyWeek, isDirty, validateWeek, weekReducer, type SlotError } from "./draft";

/**
 * Weekly hours and days off (docs/mobile-phase-3-plan.md, W-D4). Hours are a
 * draft until Save, validated first (end after start, ≥ 1 h, no overlap);
 * leaving with unsaved changes asks first.
 */
export function AvailabilityScreen() {
  const t = useTranslations("mobile.availability");
  const locale = useLocale();
  const intlLocale = dateLocale(locale);
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const schedule = useAvailability();
  const save = useSaveAvailability();
  const [week, dispatch] = useReducer(weekReducer, undefined, emptyWeek);
  const [ready, setReady] = useState(false);
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const dayNames = useMemo(() => weekdayNames(intlLocale, "long"), [intlLocale]);

  const saved = schedule.data?.timeSlots;
  const dirty = ready && isDirty(week, saved);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Load the saved schedule into the draft; later refetches only replace an untouched draft.
  useEffect(() => {
    if (schedule.data === undefined) return;
    if (!dirtyRef.current) dispatch({ type: "reset", timeSlots: schedule.data?.timeSlots });
    setReady(true);
  }, [schedule.data]);

  const errors = useMemo(() => validateWeek(week), [week]);
  const valid = Object.keys(errors).length === 0;
  const hasHours = week.days.some((day) => day.slots.length > 0);
  const calendarId = schedule.data?.id ?? null;

  usePreventRemove(dirty && !discarded, ({ repeat }) => {
    void confirmAction({
      title: t("discardTitle"),
      message: t("discardMessage"),
      confirmLabel: t("discardConfirm"),
      cancelLabel: t("keepEditing"),
      destructive: true,
    }).then((discard) => {
      if (!discard) return;
      setDiscarded(true);
      repeat();
    });
  });

  async function handleSave() {
    if (!dirty || save.isPending) return;
    if (!valid) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    try {
      await save.mutateAsync(draftToApi(week));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("saved"), tone: "success", icon: "checkmark-circle" });
    } catch (error) {
      if (handleGuard(error)) return;
      toast.show({ message: errorMessage(error, t("saveFailed")), tone: "danger" });
    }
  }

  const onCopy = useCallback((day: number) => setCopyFrom(day), []);

  const dayErrors = (index: number): Record<string, SlotError> => {
    const keys = new Set(week.days[index]?.slots.map((slot) => slot.key));
    return Object.fromEntries(Object.entries(errors).filter(([key]) => keys.has(key)));
  };

  let body;
  if (!ready && schedule.isError) {
    body = (
      <View style={styles.section}>
        <Callout tone="danger">{t("loadError")}</Callout>
        <Button variant="soft" onPress={() => void schedule.refetch()}>
          {t("retry")}
        </Button>
      </View>
    );
  } else if (!ready) {
    body = (
      <View style={styles.section} accessibilityState={{ busy: true }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={64} radius="large" />
        ))}
      </View>
    );
  } else {
    body = (
      <>
        <View style={styles.section}>
          <SectionHeader title={t("weeklyHeader")} />
          {!hasHours ? <Callout tone="info">{t(schedule.data?.flexibleWithoutHours ? "flexibleHours" : "noHours")}</Callout> : null}
          {week.days.map((day, index) => (
            <DayCard
              key={dayNames[index]}
              day={index}
              name={dayNames[index] ?? ""}
              draft={day}
              errors={dayErrors(index)}
              intlLocale={intlLocale}
              dispatch={dispatch}
              onCopy={onCopy}
            />
          ))}
        </View>
        <DaysOffSection calendarId={calendarId} intlLocale={intlLocale} />
      </>
    );
  }

  return (
    <Screen
      header={
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        </View>
      }
      footer={
        <BottomBar summary={dirty ? (valid ? t("unsaved") : t("fixErrors")) : undefined}>
          <Button onPress={() => void handleSave()} loading={save.isPending} disabled={!dirty || !valid}>
            {t("save")}
          </Button>
        </BottomBar>
      }
      contentStyle={styles.content}
    >
      <View style={styles.titles}>
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        <Text color="muted">{t("subtitle")}</Text>
      </View>
      {body}
      <CopySheet
        from={copyFrom}
        dayNames={dayNames}
        onClose={() => setCopyFrom(null)}
        onCopy={(from, to) => {
          dispatch({ type: "copyDay", from, to });
          setCopyFrom(null);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast.show({ message: t("copied", { count: to.length }), tone: "success" });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  content: { gap: SPACE["6"] },
  titles: { gap: SPACE["2"] },
  section: { gap: SPACE["3"] },
});
