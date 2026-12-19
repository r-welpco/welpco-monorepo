import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { welperWeekQuery, type BookingItem } from "@welpco/api-client/services/booking-service";
import { calendarDays, checkTimeOff, moveDay, parseDateOnly, spansSeveralDays, todayLocalIso, weekDates } from "@welpco/domain";
import { Button, Callout, Card, Chip, Heading, IconButton, SPACE, Text, TimeField, useTheme } from "@welpco/ui-native";
import { useAvailability, useAvailabilityExceptions, useAddException, useRemoveException } from "@/data/welper";
import { useTranslations } from "@/i18n";
import { formatTimeRange } from "@/features/booking/format";
import { JobRow } from "./job-row";
import { useJobFormat } from "./use-job-format";

export function WelperCalendar({ today, open }: { today: Date; open: (job: BookingItem) => void }) {
  const t = useTranslations("mobile.jobs.schedule");
  const fields = useTranslations("mobile.availability");
  const { colors } = useTheme();
  const router = useRouter();
  const format = useJobFormat();
  const locale = format.intlLocale;
  const current = todayLocalIso(today);
  const [date, setDate] = useState(current);
  const dates = weekDates(date);
  const focused = useIsFocused();
  const visits = useQuery({ ...welperWeekQuery(dates[0]!, dates[6]!), enabled: focused });
  const hours = useAvailability();
  const exceptions = useAvailabilityExceptions(hours.data?.id);
  const add = useAddException();
  const remove = useRemoveException();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState("");
  const [all, setAll] = useState(false);
  const [start, setStart] = useState("13:00");
  const [end, setEnd] = useState("14:00");
  const busy = add.isPending || remove.isPending || exceptions.isFetching;

  function go(next: string) {
    if (busy) return;
    setEditing(false);
    setAll(false);
    setRemoving("");
    add.reset();
    remove.reset();
    setDate(next);
  }

  // Working hours that load as nothing would otherwise leave the screen on "loading".
  if (visits.isError || hours.isError || exceptions.isError || (hours.isSuccess && !hours.data)) {
    return <View style={styles.stack}>
      <Callout tone="danger">{t("error")}</Callout>
      <Button variant="ghost" onPress={() => {
        void visits.refetch();
        void hours.refetch();
        if (hours.data?.id) void exceptions.refetch();
      }}>{t("retry")}</Button>
    </View>;
  }
  if (!hours.data || !visits.data || !exceptions.data) return <Text>{t("loading")}</Text>;

  const schedule = hours.data;
  const days = calendarDays(dates, visits.data.data, exceptions.data);
  const selected = days.find(day => day.date === date)!;
  const { invalid, duplicate, overlap } = checkTimeOff(selected, all, start, end);
  const display = (iso: string, options: Intl.DateTimeFormatOptions) => parseDateOnly(iso)!.toLocaleDateString(locale, options);
  const short = (iso: string) => display(iso, { month: "short", day: "numeric" });
  const long = (iso: string) => display(iso, { weekday: "long", month: "long", day: "numeric" });
  const shifts = schedule.timeSlots.filter(slot => slot.dayOfWeek === parseDateOnly(date)!.getDay());
  const work = shifts.length ? shifts.map(slot => formatTimeRange(slot.startTime, slot.endTime, locale)).join(" · ")
    : schedule.flexibleWithoutHours && !schedule.timeSlots.length ? t("flex") : t("closed");
  const picker = { placeholder: fields("pickTime"), doneLabel: fields("done"), locale, minuteInterval: 15 as const };
  const marks = [
    { label: t("booked"), color: colors.roles.primary[9] },
    { label: t("request"), color: colors.roles.warning[9] },
    { label: t("off"), color: colors.textMuted },
  ];

  return (
    <View style={styles.stack}>
      <View style={styles.bar}>
        <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("prev")} onPress={() => go(moveDay(date, -7))} />
        <Text weight="semibold">{short(dates[0]!)} – {short(dates[6]!)}, {dates[6]!.slice(0, 4)}</Text>
        <IconButton icon="chevron-forward" variant="surface" accessibilityLabel={t("next")} onPress={() => go(moveDay(date, 7))} />
      </View>
      <View style={styles.strip}>
        {days.map(day => {
          const active = day.date === date;
          const present = [day.jobs.some(j => j.status !== "pending"), day.jobs.some(j => j.status === "pending"), day.off.length > 0];
          return (
            <Pressable key={day.date} onPress={() => go(day.date)} accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={[long(day.date), t("count", { count: day.jobs.length }), day.off.length ? t("off") : ""].join(" ")}
              style={[styles.day, { backgroundColor: active ? colors.roles.primary[3] : colors.surface,
                borderColor: active ? colors.roles.primary[9] : colors.border }]}>
              <Text size="1" color="muted">{display(day.date, { weekday: "short" })}</Text>
              <Text size="4" weight="bold" color={day.date === current ? "primary" : undefined}>{Number(day.date.slice(-2))}</Text>
              <View style={styles.dots}>
                {marks.map((mark, i) => present[i] && <View key={mark.label} style={[styles.dot, { backgroundColor: mark.color }]} />)}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.bar}>
        {marks.map(mark => <View key={mark.label} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: mark.color }]} /><Text size="1" color="muted">{mark.label}</Text>
        </View>)}
      </View>
      <View style={styles.bar}>
        <View style={styles.fill}>
          <Heading size="5">{long(date)}</Heading>
          <Text size="2" color="muted">{work}</Text>
        </View>
        <Button size="2" variant="ghost" onPress={() => go(current)}>{t("today")}</Button>
      </View>
      <View style={styles.bar}>
        <Button variant="soft" size="2" onPress={() => router.push("/account/availability")}>{t("hours")}</Button>
        {!editing && date >= current && <Button size="2" onPress={() => { setEditing(true); setRemoving(""); }}>{t("block")}</Button>}
      </View>
      {editing && (
        <Card style={styles.stack}>
          <View style={styles.row}><Chip label={t("all")} selected={all} onPress={() => setAll(!all)} /></View>
          {!all && <View style={styles.row}>
            <View style={styles.fill}><TimeField {...picker} label={t("start")} value={start} onChange={setStart} /></View>
            <View style={styles.fill}><TimeField {...picker} label={t("end")} value={end} onChange={setEnd} /></View>
          </View>}
          {invalid || duplicate || overlap ? <Callout tone="warning">
            {invalid ? t("invalid") : duplicate ? t("duplicate") : t("overlap")}
          </Callout> : null}
          <View style={styles.bar}>
            <Button size="2" variant="ghost" disabled={busy} onPress={() => setEditing(false)}>{t("cancel")}</Button>
            <Button size="2" disabled={busy || duplicate || invalid} onPress={() => add.mutate({
              calendarId: schedule.id, date, ...(!all && { startTime: start, endTime: end }),
            }, { onSuccess: () => setEditing(false) })}>{overlap ? t("saveAnyway") : t("save")}</Button>
          </View>
        </Card>
      )}
      {(add.isError || remove.isError) && <Callout tone="danger">{t("failed")}</Callout>}
      {selected.conflicts && <Callout tone="warning">{t("warning")}</Callout>}
      {selected.jobs.map(job => <JobRow key={job.id} booking={job} format={format} onPress={open} />)}
      {selected.off.map(item => (
        <Card key={item.id} style={styles.stack}>
          <Text weight="semibold">{t("off")} · {item.startTime && item.endTime ? formatTimeRange(item.startTime, item.endTime, locale) : t("all")}</Text>
          {item.reason ? <Text>{item.reason}</Text> : null}
          {spansSeveralDays(item) ? <Text color="muted">{t("range")}</Text> : removing === item.id ? <>
            <Text>{t("confirm")}</Text>
            <View style={styles.bar}>
              <Button size="2" variant="ghost" onPress={() => setRemoving("")}>{t("cancel")}</Button>
              <Button size="2" color="danger" disabled={busy} onPress={() =>
                remove.mutate(item.id, { onSuccess: () => setRemoving("") })}>{t("remove")}</Button>
            </View>
          </> : <Button size="2" variant="ghost" disabled={busy} onPress={() => { setEditing(false); setRemoving(item.id); }}>{t("remove")}</Button>}
        </Card>
      ))}
      {!selected.jobs.length && !selected.off.length && <Card><Text color="muted">{t("empty")}</Text></Card>}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACE["4"] },
  row: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] },
  strip: { flexDirection: "row", gap: SPACE["1"] },
  day: { flex: 1, alignItems: "center", paddingVertical: SPACE["2"], gap: SPACE["1"], borderWidth: 1, borderRadius: 12 },
  dots: { height: 6, flexDirection: "row", gap: 2 },
  dot: { height: 6, width: 6, borderRadius: 3 },
  fill: { flex: 1 },
});
