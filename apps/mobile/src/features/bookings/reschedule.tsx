import { StyleSheet, View } from "react-native";
import { parseDateOnly } from "@welpco/domain";
import { Button, Card, Chip, ChipRow, DateField, TimeField, SPACE, Text } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { formatTimeOfDay, useDateLocale } from "@/features/booking/format";
import { ApiClientError } from "@welpco/api-client";
import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { openingRangeStart, serviceTodayIso, visitOptions, zonedStartMs } from "@welpco/domain";
import { changeAppointment, moveOpeningsQuery, type BookingItem, type MoveDetails, type MoveAction } from "@welpco/api-client/services/booking-service";

export function Reschedule({ booking }: { booking: BookingItem }) {
  const t = useTranslations("dashboard.bookingsDetail.move");
  if (booking.reschedule) return <MoveEditor booking={booking} move={booking.reschedule} />;
  if (booking.status !== "accepted" || !booking.rescheduleUnavailable) return null;
  const reason = t(`blocked.${booking.rescheduleUnavailable}`);
  return (
    <View style={styles.stack}>
      <Button variant="outline" disabled>{t(booking.seriesId ? "visit" : "open")}</Button>
      <Text color="muted" size="2">{reason}</Text>
    </View>
  );
}

function MoveEditor({ booking, move }: { booking: BookingItem; move: MoveDetails }) {
  const t = useTranslations("dashboard.bookingsDetail.move");
  const locale = useLocale();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const zone = booking.timezoneName!;
  const { pending } = move;
  const earliest = Date.parse(move.earliest);
  const first = serviceTodayIso(zone, earliest);
  const minimum = move.visitWindow && move.visitWindow.from > first ? move.visitWindow.from : first;
  const latest = move.latest ? Date.parse(move.latest) : undefined;
  const last = latest == null ? undefined : serviceTodayIso(zone, latest);
  const maximum = move.visitWindow && (!last || move.visitWindow.through < last) ? move.visitWindow.through : last;
  const from = openingRangeStart(minimum, date);
  const options = useQuery(moveOpeningsQuery(booking.id, from, editing && !pending));
  const { day, next } = visitOptions(options.data, date, time, booking.durationMinutes!, earliest, latest);
  const original = Date.parse(move.originalStart);
  const same = zonedStartMs(date, time, zone) === original;
  const when = (iso: string) => new Intl.DateTimeFormat(locale, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: zone, timeZoneName: "short",
  }).format(new Date(iso));
  const change = useMutation({
    mutationFn: (action: MoveAction) => changeAppointment(booking.id, pending, action, date, time),
    retry: false,
    onSuccess: () => { setEditing(false); setDate(""); setTime(""); },
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ["booking", booking.id] }),
      client.invalidateQueries({ queryKey: ["bookings"] }),
      booking.seriesId && client.invalidateQueries({ queryKey: ["booking-series", booking.seriesId] }),
      client.invalidateQueries({ queryKey: ["booking-openings"] }),
    ]),
  });
  const busy = change.isPending;
  const pick = (value: string) => { setDate(value); setTime(""); change.reset(); };
  const problem = change.isError ? t(change.error instanceof ApiClientError && change.error.statusCode === 503 ? "temporary" : "error") : time && same ? t("same")
    : time && options.data && !day?.fits ? t("invalid") : null;
  const success = change.isSuccess && !pending && change.variables !== "request"
    ? t(change.variables === "accept" ? (move.reusesHold ? "holdSuccess" : "accepted") : "kept") : null;
  const title = pending ? t(pending.mine ? "mine" : "theirs") : t("title");

  const dateLocale = useDateLocale();
  if (!pending && !editing) return (
    <View style={styles.stack}>
      {success && <Text accessibilityLiveRegion="polite">{success}</Text>}
      <Button variant="outline" onPress={() => { change.reset(); setEditing(true); }}>{t(booking.seriesId ? "visit" : "open")}</Button>
    </View>
  );
  return (
    <Card style={styles.stack}>
      <Text weight="semibold" size="4">{title}</Text>
      <Text color="muted">{t("current")} · {when(move.originalStart)}</Text>
      {pending ? (
        <>
          <Text weight="semibold">{t("proposed")} · {when(pending.proposedStart)}</Text>
          <Text>{t(pending.mine ? "until" : "reply", { when: when(pending.expiresAt) })}</Text>
        </>
      ) : (
        <>
          {move.latest && maximum === last && <Text color="muted">{t("limited", { when: when(move.latest) })}</Text>}
          <DateField label={t("date")} value={date || null} onChange={value => pick(value ?? "")}
            placeholder={t("date")} locale={dateLocale} doneLabel={t("done")}
            maximumDate={maximum ? parseDateOnly(maximum) ?? undefined : undefined}
            minimumDate={parseDateOnly(minimum) ?? undefined} initialPickerDate={parseDateOnly(minimum) ?? undefined} />
          <TimeField label={t("time")} value={time || null} onChange={value => setTime(value ?? "")}
            placeholder={t("time")} locale={dateLocale} doneLabel={t("done")} minuteInterval={15}
            initialPickerTime={day?.starts[0] ?? "09:00"} />
          <Text color="muted" size="2">{t("zone", { zone })}</Text>
          {options.isFetching ? <Text>{t("loading")}</Text> : options.isError ? (
            <Button variant="outline" onPress={() => void options.refetch()}>{t("retry")}</Button>
          ) : day?.starts.length ? (
            <ChipRow bleed={false} accessibilityLabel={t("available")}>
              {day.starts.filter(start => zonedStartMs(date, start, zone) !== original).map(start => (
                <Chip key={start} label={formatTimeOfDay(start, dateLocale)} selected={time === start}
                  onPress={() => setTime(start)} />
              ))}
            </ChipRow>
          ) : (
            <>
              {!next && move.latest ? <Text>{t("none")}</Text> : date && <Text>{t("empty")}</Text>}
              {next && <Button variant="ghost" onPress={() => pick(next.date)}>
                {parseDateOnly(next.date)!.toLocaleDateString(dateLocale, { weekday: "long", month: "short", day: "numeric" })}
              </Button>}
            </>
          )}
        </>
      )}
      <Text color="muted" size="2">{booking.seriesId && t("visitNote") + " "}{t("note")}</Text>
      {move.reusesHold && <Text size="2">{t("hold")}</Text>}
      {problem && <Text accessibilityLiveRegion="polite">{problem}</Text>}
      {!pending?.mine && <Button disabled={busy || (!pending && (!day?.fits || same || options.isError))}
        onPress={() => change.mutate(pending ? "accept" : "request")}>{t(pending ? "accept" : "request")}</Button>}
      <Button variant="outline" disabled={busy} onPress={() => pending
        ? change.mutate(pending.mine ? "withdraw" : "decline") : setEditing(false)}>
        {t(!pending ? "close" : pending.mine ? "withdraw" : "decline")}
      </Button>
    </Card>
  );
}

const styles = StyleSheet.create({ stack: { gap: SPACE["3"] } });
