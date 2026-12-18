import { useQuery } from "@tanstack/react-query";
import { bookingOpeningsQuery } from "@welpco/api-client/services/booking-service";
import { useNow } from "@/features/jobs/use-now";
import { useCustomerProfile } from "@/data/profile";
import { SearchAddressNotice } from "@/features/booking/search-address-notice";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { formatCad, fromMinutes, openingRangeStart, parseDateOnly, serviceTodayIso, toMinutes, visitOptions, zonedStartMs } from "@welpco/domain";
import {
  Banner,
  BottomBar,
  Button,
  Card,
  Chip,
  ChipRow,
  DateField,
  FORM_SPACING,
  Icon,
  SPACE,
  Text,
  TimeField,
} from "@welpco/ui-native";
import { createBookingTimesSchema, fieldErrors } from "@welpco/validation";
import { useBookingFlow } from "@/features/booking/booking-flow";
import { BookingStepScreen } from "@/features/booking/components/booking-step-screen";
import { RepeatSection } from "@/features/booking/components/repeat-section";
import { useFormatDuration } from "@/features/booking/copy";
import { TIME_STEP_MINUTES } from "@/features/booking/draft";
import { formatTimeOfDay, useDateLocale, visitLabel } from "@/features/booking/format";
import { repeatEndProblem } from "@/features/booking/repeat";
import { useLocale, useTranslations } from "@/i18n";

type TimesField = "scheduledDate" | "startTime" | "endTime";

/** Step 2 — When: date, start and end, with the welper's hours for that day. */
export default function WhenStep() {
  const t = useTranslations("mobile.booking.when");
  const tf = useTranslations("mobile.booking.flow");
  const tn = useTranslations("dashboard.bookingNew");
  const tc = useTranslations("mobile.shell.common");
  const router = useRouter();
  const locale = useLocale();
  const dateLocale = useDateLocale();
  const formatDuration = useFormatDuration();
  const { draft, dispatch, welperName, durationMinutes, price } = useBookingFlow();
  const [showErrors, setShowErrors] = useState(false);

  const zone = useCustomerProfile().data?.serviceTimeZone;
  const now = useNow(30_000);
  const serviceDay = serviceTodayIso(zone, now);
  const schema = useMemo(
    () =>
      createBookingTimesSchema({
        dateRequired: t("errors.dateRequired"),
        dateInvalid: t("errors.dateInvalid"),
        datePast: t("errors.datePast"),
        startTimeRequired: t("errors.startTimeRequired"),
        endTimeRequired: t("errors.endTimeRequired"),
        timeInvalid: t("errors.timeInvalid"),
        endBeforeStart: tn("endAfterStart"),
        durationTooShort: tn("minDuration"),
        durationTooLong: tn("maxDuration"),
      }, { today: serviceDay }),
    [t, tn, serviceDay],
  );
  const parsed = schema.safeParse({
    scheduledDate: draft.date ?? "",
    startTime: draft.startTime ?? "",
    endTime: draft.endTime ?? "",
  });
  const errors: Partial<Record<TimesField, string>> = parsed.success ? {} : fieldErrors<TimesField>(parsed.error);
  const start = zonedStartMs(draft.date, draft.startTime, zone);
  const past = start !== null && start <= now;
  // A bad window (end before start, too short or long) is worth flagging as soon as both times exist.
  const windowError = draft.startTime && draft.endTime ? errors.endTime : undefined;
  const shown = (field: TimesField) => (showErrors ? errors[field] : field === "endTime" ? windowError : undefined);

  const [preferredMinutes, setPreferredMinutes] = useState(60);
  const length = durationMinutes && !windowError ? durationMinutes : preferredMinutes;
  const { data: openings, isError, refetch } = useQuery(
    bookingOpeningsQuery(draft.welperId, openingRangeStart(serviceDay, draft.date)),
  );
  const options = useMemo(
    () => visitOptions(openings, draft.date, draft.startTime, length, now),
    [openings, draft.date, draft.startTime, length, now],
  );
  const nearest = options.day?.nearest;
  const nextDate = options.next?.date;
  const unavailable = parsed.success && !past && !options.day?.fits;
  const dayLabel = (date: string) => new Intl.DateTimeFormat(dateLocale, {
    weekday: "short", day: "numeric", month: "short",
  }).format(parseDateOnly(date)!);

  function chooseTime(startTime: string, minutes: number) {
    const end = (toMinutes(startTime) ?? 0) + minutes;
    if (end >= 1440) {
      dispatch({ type: "clearTimes" });
    } else {
      dispatch({ type: "useSlot", startTime, endTime: fromMinutes(end) });
    }
  }

  const today = parseDateOnly(serviceDay) ?? undefined;
  const estimate =
    price?.estimatedSubtotal != null && price.durationMinutes != null
      ? t("estimate", { amount: formatCad(price.estimatedSubtotal, locale), duration: formatDuration(price.durationMinutes) })
      : undefined;

  function onContinue() {
    if (!parsed.success || past || !openings || isError || unavailable || repeatEndProblem(draft)) {
      setShowErrors(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    router.push("/book/review");
  }

  return (
    <BookingStepScreen
      step={2}
      title={t("title")}
      subtitle={visitLabel(draft, dateLocale) || t("subtitle")}
      footer={
        <BottomBar
          aside={
            price?.estimatedSubtotal != null && price.durationMinutes != null ? (
              <View accessible accessibilityLabel={estimate}>
                <Text size="4" weight="semibold" color="primary">
                  {formatCad(price.estimatedSubtotal, locale)}
                </Text>
                <Text size="2" color="muted">
                  {t("estimateNote", { duration: formatDuration(price.durationMinutes) })}
                </Text>
              </View>
            ) : undefined
          }
        >
          <Button disabled={!openings || isError || unavailable || past || !!draft.slotError} onPress={onContinue}>{tf("continue")}</Button>
        </BottomBar>
      }
    >
      {draft.search?.date && draft.date === draft.search.date && draft.startTime === (draft.search.startTime ?? null) && draft.endTime === (draft.search.endTime ?? null) ? (
        <Text color="primary" weight="medium" size="2">{tf("fromSearch")}</Text>
      ) : null}
      <SearchAddressNotice postalCode={draft.search?.postalCode} editable />
      {draft.slotError && !unavailable ? <Banner tone="danger" title={t("slotErrorTitle")} message={draft.slotError} /> : null}

      <Card style={styles.hours}>
        <Text weight="semibold">{t("length")}</Text>
        <ChipRow bleed={false} accessibilityLabel={t("length")}>
          {[60, 120, 180, 240].map((minutes) => (
            <Chip key={minutes} label={formatDuration(minutes)} selected={length === minutes} onPress={() => {
              setPreferredMinutes(minutes);
              if (draft.startTime) chooseTime(draft.startTime, minutes);
            }} />
          ))}
        </ChipRow>
        {isError ? (
          <>
            <Text color="muted">{t("loadFailed")}</Text>
            <Button variant="soft" onPress={() => void refetch()}>{t("retry")}</Button>
          </>
        ) : !openings ? <Text color="muted">{t("checking")}</Text> : (
          <>
            <ChipRow bleed={false} accessibilityLabel={tn("dateLabel")}>
              {options.days.map(({ date, starts }) => (
                <Chip key={date} label={dayLabel(date)} disabled={!starts.length} selected={draft.date === date}
                  onPress={() => dispatch({ type: "setDate", date })} />
              ))}
            </ChipRow>
            {openings.flexible && <Text size="2" color="muted">{t("byRequest", { name: welperName })}</Text>}
            {!options.next || options.day?.starts.length === 0 ? (
              <>
                <Text color="muted">{t("noTimes")}</Text>
                {nextDate && <Button size="2" variant="soft" onPress={() => dispatch({ type: "setDate", date: nextDate })}>
                  {t("tryDay", { day: dayLabel(nextDate) })}
                </Button>}
              </>
            ) : unavailable ? (
              <>
                <Banner tone="warning" title={t("slotErrorTitle")} message={t("taken")} />
                {nearest && <Button size="2" variant="soft" onPress={() => chooseTime(nearest, length)}>
                  {t("tryDay", { day: formatTimeOfDay(nearest, dateLocale) })}
                </Button>}
              </>
            ) : !draft.date ? <Text color="muted">{t("pickDay")}</Text> : null}
            {!!options.day?.starts.length && (
              <>
                <Text weight="semibold">{t("starts")}</Text>
                <ChipRow bleed={false} accessibilityLabel={t("starts")}>
                  {options.day.starts.map((time) => (
                    <Chip key={time} label={formatTimeOfDay(time, dateLocale)} selected={time === draft.startTime}
                      onPress={() => chooseTime(time, length)} />
                  ))}
                </ChipRow>
              </>
            )}
          </>
        )}
      </Card>

      <Card style={styles.fields}>
        <DateField
          label={tn("dateLabel")}
          required
          value={draft.date}
          onChange={(date) => dispatch({ type: "setDate", date })}
          placeholder={t("datePlaceholder")}
          locale={dateLocale}
          doneLabel={tc("done")}
          minimumDate={today}
          initialPickerDate={today}
          error={shown("scheduledDate")}
        />

        <View style={styles.times}>
          <View style={styles.time}>
            <TimeField
              label={tn("startTimeLabel")}
              required
              value={draft.startTime}
              onChange={(time) => dispatch({ type: "setStartTime", time, duration: length })}
              placeholder={t("startPlaceholder")}
              locale={dateLocale}
              doneLabel={tc("done")}
              minuteInterval={TIME_STEP_MINUTES}
              initialPickerTime={options.day?.starts[0] ?? "09:00"}
              error={past ? t("errors.pastTime") : shown("startTime")}
            />
          </View>
          <View style={styles.time}>
            <TimeField
              label={tn("endTimeLabel")}
              required
              value={draft.endTime}
              onChange={(time) => dispatch({ type: "setEndTime", time })}
              placeholder={t("endPlaceholder")}
              locale={dateLocale}
              doneLabel={tc("done")}
              minuteInterval={TIME_STEP_MINUTES}
              initialPickerTime={draft.startTime ?? "11:00"}
              error={shown("endTime")}
            />
          </View>
        </View>

        {durationMinutes !== null ? (
          <View style={styles.duration} accessible accessibilityLiveRegion="polite">
            <Icon name="hourglass-outline" size={18} color="primary" />
            <Text size="2" weight="semibold" color="primary" style={styles.durationText}>
              {t("duration", { duration: formatDuration(durationMinutes) })}
            </Text>
          </View>
        ) : null}
      </Card>

      <RepeatSection showErrors={showErrors} />

    </BookingStepScreen>
  );
}

const styles = StyleSheet.create({
  fields: { gap: FORM_SPACING.fieldGap + SPACE["1"] },
  times: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["3"] },
  time: { flexGrow: 1, flexBasis: 120 },
  durationText: { flexShrink: 1 },
  duration: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  hours: { gap: SPACE["3"] },
});
