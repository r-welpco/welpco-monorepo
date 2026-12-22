import { useState } from "react";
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
  SegmentedControl,
  Skeleton,
  SPACE,
  Text,
  useToast,
} from "@welpco/ui-native";
import { useAvailability, useSaveAvailability } from "@/data/welper";
import { weekdayNames } from "@/features/welper/format";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { HoursCalendar } from "./hours-calendar";
import { HoursCard } from "./hours-card";
import { DaysOffSection } from "./days-off-section";
import { getUpcomingBookings } from "@welpco/api-client/services/booking-service";
import { narrowsHours, weeklyVisitImpact, todayLocalIso, apiDayToUi, groupedHours, hoursLabel, type TimeOffAction, type HoursDraft } from "@welpco/domain";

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
  const [draft, setDraft] = useState<HoursDraft | null>(null);
  const [timeOff, setTimeOff] = useState<TimeOffAction | null>(null);
  const [view, setView] = useState<"groups" | "calendar" | "preview">("groups");
  const [checking, setChecking] = useState(false);
  const busy = checking || save.isPending;
  const [discarded, setDiscarded] = useState(false);
  const dayNames = weekdayNames(intlLocale, "long");
  const editor = groupedHours(schedule.data, draft);
  const { groups, minutes, days, dirty, valid, stale, errors, update } = editor;
  const blocked = stale || schedule.isError || !schedule.data || schedule.data.readOnly;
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
    if (blocked || !schedule.data || !update || busy) return;
    if (narrowsHours(schedule.data, update.timeSlots)) {
      setChecking(true);
      try {
        const visits = await getUpcomingBookings(todayLocalIso());
        const count = weeklyVisitImpact(schedule.data, update.timeSlots, visits.data);
        if (count && !await confirmAction({
          title: t("grid.reviewTitle"),
          message: t("grid.reviewMessage", { count }),
          confirmLabel: t("save"),
          cancelLabel: t("keepEditing"),
        })) return;
      } catch (error) {
        if (!handleGuard(error)) toast.show({ message: t("grid.checkFailed"), tone: "danger" });
        return;
      } finally {
        setChecking(false);
      }
    }
    try {
      await save.mutateAsync(update);
      setDraft(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("saved"), tone: "success", icon: "checkmark-circle" });
    } catch (error) {
      if (handleGuard(error)) return;
      void schedule.refetch();
      toast.show({ message: errorMessage(error, t("saveFailed")), tone: "danger" });
    }
  }

  let body;
  if (schedule.isError) {
    body = (
      <View style={styles.section}>
        <Callout tone="danger">{t("loadError")}</Callout>
        <Button variant="soft" onPress={() => void schedule.refetch()}>
          {t("retry")}
        </Button>
      </View>
    );
  } else if (!schedule.data) {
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
          <SegmentedControl<"groups" | "calendar" | "preview">
            accessibilityLabel={t("weeklyHeader")}
            value={view}
            onChange={(next) => {
              if (valid) setView(next);
              else toast.show({ message: t("fixErrors"), tone: "danger" });
            }}
            segments={[
              { value: "groups", label: t("grid.groups") },
              { value: "calendar", label: t("grid.calendar") },
              { value: "preview", label: t("grid.preview") },
            ]}
          />
          <View style={styles.summary}>
            <Text weight="semibold" style={styles.flex} accessibilityLiveRegion="polite">
              {valid && days ? view === "preview" ? t("grid.base", { duration: hoursLabel(minutes) }) : t("summary", { duration: hoursLabel(minutes), days }) : t("weeklyHeader")}
            </Text>
            {draft && !stale && view !== "preview" ? (
              <Button size="2" variant="ghost" icon="arrow-undo-outline" disabled={busy}
                onPress={() => setDraft(draft.previous)}>{t("undo")}</Button>
            ) : null}
          </View>
          {stale || schedule.data.readOnly ? (
            <Callout tone="danger">{t(stale ? "stale" : "readOnly")}</Callout>
          ) : null}
          {!groups.length ? <Callout tone="info">{t(schedule.data.flexibleWithoutHours ? "flexibleHours" : "noHours")}</Callout> : null}
          {view !== "groups" ? (
            <HoursCalendar key={view} welperId={schedule.data.welperId} onTimeOff={setTimeOff} editor={editor} preview={view === "preview" ? schedule.data : undefined}
              disabled={!!blocked || busy} onChange={setDraft} />
          ) : groups.map((group, index) => {
            const issue = errors[index];
            const error = !issue ? null : issue.code === "overlap"
              ? t("errors.overlap", { day: dayNames[apiDayToUi(issue.day!)]! })
              : t(`errors.${issue.code}`);
            return (
              <HoursCard
                key={index}
                group={group}
                index={index}
                locale={intlLocale}
                error={error}
                disabled={!!blocked || busy}
                onChange={(patch) => setDraft(editor.edit(index, patch))}
                onRemove={() => setDraft(editor.remove(index))}
              />
            );
          })}
          {view === "groups" && <Button variant="outline" icon="add" disabled={blocked || busy || !valid}
            onPress={() => setDraft(editor.add())}>{t("addSlot")}</Button>}
          <Text size="2" color="muted">{t("protected")}</Text>
        </View>
        <DaysOffSection action={timeOff} onAction={setTimeOff} calendarId={calendarId} intlLocale={intlLocale} />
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
      footer={view === "preview" && !dirty ? undefined : (
        <BottomBar row summary={dirty ? (valid ? t("unsaved") : t("fixErrors")) : undefined}>
          {draft ? (
            <Button variant="outline" disabled={busy} onPress={() => setDraft(null)}>{t("discardConfirm")}</Button>
          ) : null}
          <Button onPress={() => void handleSave()} loading={busy} disabled={busy || blocked || !update}>
            {t("save")}
          </Button>
        </BottomBar>
      )}
      contentStyle={styles.content}
    >
      <View style={styles.titles}>
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        <Text color="muted">{t(view === "preview" ? "grid.intro" : view === "calendar" ? "grid.weekly" : "subtitle")}</Text>
      </View>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: "row", alignItems: "center", minHeight: 40, gap: SPACE["2"] },
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  content: { gap: SPACE["6"] },
  titles: { gap: SPACE["2"] },
  section: { gap: SPACE["3"] },
});
