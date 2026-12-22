import { useState } from "react";
import { useIsFocused, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { calendarPaletteQuery } from "@welpco/api-client/services/profile-service";
import { CalendarColors } from "./calendar-colors";
import { welperWeekQuery } from "@welpco/api-client/services/booking-service";
import { useAvailabilityExceptions } from "@/data/welper";
import { ScrollView, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { CalendarBody, CalendarContainer, CalendarHeader } from "@howljs/calendar-kit";
import {
  calendarColors, calendarKinds, paletteName, type CalendarPalette,
  moveDay, parseDateOnly, previewPage, previewWeek, timeOffAction, todayLocalIso, weekDates, type PreviewBlock,
  apiDayToUi, gridBounds, gridClock, gridDate, gridError, gridInterval, gridRange,
  type ApiTimeSlot, type IntervalSelection, type WeeklyGridProps,
} from "@welpco/domain";
import { Button, IconButton, PAGE_GUTTER, RADIUS, Sheet, SPACE, Text, TimeField, useTheme } from "@welpco/ui-native";
import { weekdayNames } from "@/features/welper/format";
import { dateLocale, useLocale, useTranslations } from "@/i18n";

export function HoursCalendar({ welperId, editor, disabled: blocked, onChange, onTimeOff, preview }: WeeklyGridProps) {
  const disabled = blocked || !!preview;
  const { colors, scheme } = useTheme();
  const preference = calendarPaletteQuery(welperId);
  const saved = paletteName(useQuery(preference).data);
  const [draft, setDraft] = useState<CalendarPalette | null>(null);
  const palette = calendarColors(draft ?? saved, scheme === "dark");
  const t = useTranslations("mobile.availability");
  const locale = dateLocale(useLocale());
  const names = weekdayNames(locale, "long");
  const short = weekdayNames(locale, "short");
  const today = todayLocalIso();
  const [page, setPage] = useState(() => preview ? previewPage(today) : 0);
  const [width, setWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState<IntervalSelection | null>(null);
  const [notice, setNotice] = useState("");
  const focused = useIsFocused();
  const router = useRouter();
  const [week, setWeek] = useState(0);
  const [detail, setDetail] = useState<PreviewBlock | null>(null);
  const dates = weekDates(moveDay(today, week * 7));
  const firstVisible = dates[page * 2]!;
  const visits = useQuery({ ...welperWeekQuery(dates[0]!, dates[6]!), enabled: !!preview && focused });
  const timeOff = useAvailabilityExceptions(preview?.id ?? "");
  const plan = preview && previewWeek(dates, editor.intervals, preview, visits.data?.data ?? [], timeOff.data ?? [], expanded);
  const intervals = plan?.blocks ?? editor.intervals;
  const { start, end } = plan?.bounds ?? gridBounds(intervals, expanded);
  const dateLabel = (date: string) => parseDateOnly(date)!.toLocaleDateString(locale, { month: "short", day: "numeric" });
  const range = dateLabel(firstVisible) + " – " + dateLabel(dates[page * 2 + 2]!) + ", " + dates[page * 2 + 2]!.slice(0, 4);
  const warningDate = plan?.conflict ?? plan?.outside;
  const blockTime = (block: PreviewBlock) => block.untimed
    ? t(block.kind === "off" ? "grid.allDay" : "grid.unknown") : gridClock(block.startTime, locale) + " – " + gridClock(block.endTime, locale);
  const failed = visits.isError || timeOff.isError;
  const loading = visits.isPending || timeOff.isPending;
  function openPreview(block?: PreviewBlock) {
    if (!block) return;
    const action = !blocked && timeOffAction(block, today);
    if (action) onTimeOff(action);
    else setDetail(block);
  }

  function navigate(next: number, nextPage: number) {
    setWeek(next);
    setPage(nextPage);
    setDetail(null);
  }
  // One pair of arrows walks through the days, then the weeks.
  function step(by: 1 | -1) {
    const next = page + by;
    if (next < 0) navigate(week - 1, 2);
    else if (next > 2) navigate(week + 1, 0);
    else navigate(week, next);
  }
  const result = selection && editor.changeInterval(selection.original, selection.value);
  const issue = gridError(result?.error ?? null);
  const day = (value: ApiTimeSlot) => names[apiDayToUi(value.dayOfWeek)]!;
  const events = intervals.map((slot, id) => {
    const range = gridRange(slot);
    return {
      id: String(id),
      title: plan ? t(`grid.${plan.blocks[id]!.kind}`) : day(slot),
      slot,
      color: palette[plan?.blocks[id]?.kind ?? "working"].background,
      start: { dateTime: range.start.toISOString() },
      end: { dateTime: range.end.toISOString() },
    };
  });

  function create(iso?: string, until?: string) {
    if (!iso || disabled) return;
    const date = new Date(iso);
    date.setMinutes(Math.floor(date.getMinutes() / 15) * 15, 0, 0);
    const value = gridInterval(date, until ? new Date(until) : undefined);
    setNotice(value ? "" : t("grid.overnight"));
    setSelection(value && { original: null, value });
  }

  function apply(remove = false) {
    if (!selection || disabled) return;
    const change = remove ? editor.changeInterval(selection.original, null) : result;
    if (change?.draft) onChange(change.draft);
    setSelection(null);
  }

  return (
    <View style={styles.section}>
      {plan && <>
        <View style={styles.nav}>
          <IconButton icon="chevron-back" accessibilityLabel={t("grid.previous")} disabled={week === 0 && page === 0}
            onPress={() => step(-1)} />
          <Text weight="semibold" accessibilityLiveRegion="polite">{range}</Text>
          <IconButton icon="chevron-forward" accessibilityLabel={t("grid.next")} onPress={() => step(1)} />
        </View>
        {failed ? <>
          <Text color="danger" accessibilityRole="alert">{t("grid.failed")}</Text>
          <Button variant="outline" onPress={() => { void visits.refetch(); void timeOff.refetch(); }}>{t("grid.retry")}</Button>
        </> : loading ? <Text color="muted">{t("grid.load")}</Text> : null}
      </>}
      {(!plan || (!failed && !loading)) && <>
        <View style={styles.actions}>
          {plan && <Button size="2" variant="soft" disabled={blocked}
            onPress={() => onTimeOff({ date: firstVisible < today ? today : firstVisible })}>
            {t("grid.block")}
          </Button>}
          <CalendarColors saved={saved} draft={draft} setDraft={setDraft} queryKey={preference.queryKey} />
          <Button size="2" variant="ghost" onPress={() => setExpanded(!expanded)}>
            {t(expanded ? "grid.compact" : "grid.fullDay")}
          </Button>
          {week > 0 && <Button size="2" variant="ghost" onPress={() => navigate(0, previewPage(today))}>{t("grid.current")}</Button>}
        </View>
        {plan && <View style={styles.legend}>
          {calendarKinds.map(kind =>
            <View key={kind} style={styles.key}>
              <View style={[styles.dot, { backgroundColor: palette[kind].accent }]} />
              <Text size="1" weight="semibold">{t(`grid.${kind}`)}</Text>
            </View>)}
        </View>}
        {plan && warningDate && <Text color="muted" size="2">
          {dateLabel(warningDate)} · {t(plan.conflict ? "grid.conflict" : "grid.outside")}
        </Text>}
        <Text color="muted" size="2">{t(plan ? editor.dirty ? "grid.draft" : "grid.read" : "grid.hint")}</Text>
        {!plan && <View style={styles.nav}>
          <IconButton icon="chevron-back" accessibilityLabel={t("grid.previous")} disabled={page === 0}
            onPress={() => setPage(page - 1)} />
          <Text weight="semibold" accessibilityLiveRegion="polite">{short[page * 2]} – {short[page * 2 + 2]}</Text>
          <IconButton icon="chevron-forward" accessibilityLabel={t("grid.next")} disabled={page === 2}
            onPress={() => setPage(page + 1)} />
        </View>}
        {notice ? <Text color="danger" accessibilityRole="alert">{notice}</Text> : null}
        <View accessibilityLabel={t("grid.busy")} style={[styles.frame, { borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2)}>
          {width > 0 && (
            <GestureHandlerRootView style={{ height: (end - start) / 60 * 44 + 66 }}>
              <CalendarContainer
                key={week + "-" + page + "-" + start + "-" + end}
                calendarWidth={width}
                numberOfDays={3}
                minDate={gridDate(0)}
                maxDate={gridDate(6)}
                initialDate={gridDate(page * 2)}
                allowHorizontalSwipe={false}
                scrollByDay
                scrollToNow={false}
                start={start}
                end={end}
                hourWidth={52}
                initialTimeIntervalHeight={44}
                minTimeIntervalHeight={44}
                maxTimeIntervalHeight={44}
                events={events}
                theme={{
                  colors: { primary: colors.roles.primary[9], text: colors.text, background: colors.surface,
                    border: colors.borderStrong, onBackground: colors.text },
                  hourTextStyle: { fontSize: 11, color: colors.text },
                }}
                onPressEvent={({ slot, id }) => {
                  if (plan) return openPreview(plan.blocks[Number(id)]);
                  if (disabled || !slot) return;
                  setNotice("");
                  setSelection({ original: slot, value: slot });
                }}
                onPressBackground={(e) => create(e.dateTime)}
                allowDragToCreate={!disabled}
                dragStep={15}
                onDragCreateEventEnd={(e) => create(e.start.dateTime, e.end.dateTime)}
              >
                <CalendarHeader dayBarHeight={38} renderDayItem={({ dateUnix }) => {
                  const index = apiDayToUi(new Date(dateUnix).getDay());
                  return <Text size="2" weight="semibold" style={styles.day}>
                    {short[index]}{plan ? " " + Number(dates[index]!.slice(-2)) : ""}
                  </Text>;
                }} />
                <CalendarBody hourFormat={locale.startsWith("fr") ? "HH:mm" : "h A"} showNowIndicator={false}
                  renderEvent={(event) => {
                    const slot: ApiTimeSlot = event.slot;
                    const block = plan?.blocks[Number(event.id)];
                    const tone = palette[block?.kind ?? "working"];
                    const narrow = block && (event._internal.total ?? 1) > 1;
                    return (
                      <View style={[styles.event, narrow && styles.narrow, { borderColor: tone.accent, backgroundColor: tone.background }]}>
                        {block && <Text weight="semibold" size="1" style={{ color: tone.text }} numberOfLines={1} adjustsFontSizeToFit>
                          {t(`grid.${block.kind}`)}
                        </Text>}
                        <Text weight="semibold" size="1" style={{ color: tone.text }} numberOfLines={narrow ? 2 : 1} adjustsFontSizeToFit>
                          {block?.untimed ? blockTime(block) : gridClock(slot.startTime, locale) + (narrow ? "\n" : " – ") + gridClock(slot.endTime, locale)}
                        </Text>
                      </View>
                    );
                  }} />
              </CalendarContainer>
            </GestureHandlerRootView>
          )}
        </View>
      </>}
      {detail && <Sheet visible onClose={() => setDetail(null)} closeLabel={t("done")}
        title={t(`grid.${detail.kind}`) + " · " + dateLabel(detail.date)}>
        <View style={styles.sheet}>
          <Text weight="semibold">{blockTime(detail)}{detail.name ? " · " + detail.name : ""}</Text>
          <Text color="muted">{t(detail.outside ? "grid.outside" : "protected")}</Text>
          {detail.bookingId && <Button onPress={() => {
            setDetail(null);
            router.push({ pathname: "/jobs/[id]", params: { id: detail.bookingId! } });
          }}>{t("grid.openBooking")}</Button>}
        </View>
      </Sheet>}
      {selection && (
        <Sheet visible onClose={() => setSelection(null)} title={t("grid.edit", { day: day(selection.value) })}
          closeLabel={t("cancel")}>
          <ScrollView contentContainerStyle={styles.sheet}>
            <Text color="muted">{t("grid.weekly")}</Text>
            <View style={styles.nav}>
              {(["start", "end"] as const).map((key) => {
                const value = key === "start" ? selection.value.startTime : selection.value.endTime;
                return (
                  <View key={key} style={styles.flex}>
                    <TimeField label={t(key)} locale={locale} doneLabel={t("done")} placeholder={t("pickTime")}
                      value={value} minuteInterval={Number(value.slice(-2)) % 15 ? 1 : 15}
                      onChange={(v) => setSelection({ ...selection, value: {
                        ...selection.value, [key + "Time"]: key === "end" && v === "00:00" ? "24:00" : v,
                      } })} />
                  </View>
                );
              })}
            </View>
            {issue && <Text color="danger" accessibilityRole="alert">{t(issue, { day: day(selection.value) })}</Text>}
            <Button disabled={disabled || !result?.draft} onPress={() => apply()}>{t("grid.apply")}</Button>
            {selection.original && <Button variant="outline" disabled={disabled}
              onPress={() => apply(true)}>{t("grid.remove")}</Button>}
          </ScrollView>
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] },
  key: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] },
  dot: { width: 10, height: 10, borderRadius: 3 },
  legend: { flexDirection: "row", gap: SPACE["3"], flexWrap: "wrap" },
  sheet: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  day: { textAlign: "center", width: "100%" },
  section: { gap: SPACE["3"] },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] },
  frame: { borderWidth: 1, borderRadius: RADIUS.medium, overflow: "hidden" },
  narrow: { paddingHorizontal: 1 },
  event: { flex: 1, padding: SPACE["1"], borderLeftWidth: 3 },
});
