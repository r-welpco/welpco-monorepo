import { formatTimeRange } from "@/features/booking/format";
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useQuery } from "@tanstack/react-query";
import { welperWeekQuery } from "@welpco/api-client/services/booking-service";
import { holidayName, reviewTimeOff, type TimeOffAction, type TimeOffDraft, parseDateOnly, todayLocalIso } from "@welpco/domain";
import {
  BottomBar,
  Button,
  Callout,
  TimeField,
  DateField,
  IconButton,
  ListItem,
  ListSection,
  PAGE_GUTTER,
  SectionHeader,
  SegmentedControl,
  Sheet,
  SkeletonListItem,
  SPACE,
  Text,
  TextArea,
  useToast,
} from "@welpco/ui-native";
import {
  useAddException,
  useAvailabilityExceptions,
  useHolidays,
  useRemoveException,
  useWelperProfile,
} from "@/data/welper";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import {
  DAY_OFF_REASON_MAX,
  dayCount,
  holidayRows,
  upcomingDaysOff,
  validateDayOff,
  type DayOff,
  type DayOffError,
} from "./days-off";

function formatDay(iso: string, intlLocale: string, withWeekday = true): string {
  const date = parseDateOnly(iso);
  if (!date) return iso;
  const options: Intl.DateTimeFormatOptions = withWeekday
    ? { weekday: "short", month: "short", day: "numeric" }
    : { month: "short", day: "numeric" };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(intlLocale, options).format(date);
}

function formatRange(dayOff: Pick<DayOff, "start" | "end">, intlLocale: string): string {
  if (dayOff.start === dayOff.end) return formatDay(dayOff.start, intlLocale);
  return `${formatDay(dayOff.start, intlLocale)} – ${formatDay(dayOff.end, intlLocale)}`;
}

interface AddDayOffSheetProps {
  initial: TimeOffDraft;
  calendarId: string;
  intlLocale: string;
  onClose: () => void;
}

function AddDayOffSheet({ initial, calendarId, intlLocale, onClose }: AddDayOffSheetProps) {
  const t = useTranslations("mobile.availability.daysOff");
  const tr = useTranslations("mobile.availability");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const add = useAddException();
  const [kind, setKind] = useState<"single" | "partial" | "range">(
    initial.startTime ? "partial" : initial.endDate && initial.endDate !== initial.date ? "range" : "single");
  const [start, setStart] = useState<string | null>(initial.date ?? null);
  const [end, setEnd] = useState<string | null>(initial.endDate ?? null);
  const [startTime, setStartTime] = useState(initial.startTime ?? "12:00");
  const [endTime, setEndTime] = useState(initial.endTime ?? "13:00");
  const [reason, setReason] = useState(initial.reason ?? "");
  const [error, setError] = useState<DayOffError | null>(null);
  const todayIso = todayLocalIso();
  const today = parseDateOnly(todayIso) ?? new Date();
  const partial = kind === "partial";
  const date = start ?? "";
  const endDate = kind === "range" ? end ?? "" : date;
  const times = partial ? { startTime, endTime } : {};
  const checkDates = !!parseDateOnly(date) && !!parseDateOnly(endDate) && date >= todayIso && endDate >= date;
  const visits = useQuery({ ...welperWeekQuery(date, endDate), enabled: checkDates });
  const exceptions = useAvailabilityExceptions(calendarId);
  const review = reviewTimeOff({ date, endDate, ...times }, todayIso, calendarId,
    visits.data?.data ?? [], exceptions.data ?? []);
  const failed = visits.isError || exceptions.isError;
  const checking = visits.isPending || visits.isFetching || exceptions.isPending || exceptions.isFetching;
  const disabled = review.invalid || review.duplicate || checking || failed || add.isPending;
  const warning = !date || !endDate ? null : review.invalidDate ? "invalidDate" : review.invalid ? "invalidTime"
    : failed ? "failed" : checking ? "checking" : review.duplicate ? "duplicate" : review.overlap ? "overlap" : null;
  const range = kind === "range";
  const errorText = (field: DayOffError["field"]) =>
    error?.field === field ? t(`errors.${error.code}`, { max: DAY_OFF_REASON_MAX }) : undefined;

  async function submit() {
    const problem = validateDayOff({ start, end: range ? end : null, reason }, range);
    setError(problem);
    if (disabled || problem || !start) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    try {
      await add.mutateAsync({ calendarId, date: start, endDate: range ? end : null, ...times, reason });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("added"), tone: "success", icon: "checkmark-circle" });
      onClose();
    } catch (err) {
      if (handleGuard(err)) return;
      toast.show({ message: errorMessage(err, t("addFailed")), tone: "danger" });
    }
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
        <SegmentedControl<"single" | "partial" | "range">
          accessibilityLabel={t("kindLabel")}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setError(null);
          }}
          segments={[
            { value: "single", label: t("single") },
            { value: "partial", label: t("partial") },
            { value: "range", label: t("range") },
          ]}
        />
        <DateField
          label={range ? t("firstDay") : t("date")}
          required
          value={start}
          onChange={(value) => {
            setStart(value);
            if (end && end < value) setEnd(null);
            setError(null);
          }}
          placeholder={t("pickDate")}
          locale={intlLocale}
          doneLabel={tr("done")}
          minimumDate={today}
          error={errorText("start")}
        />
        {range ? (
          <DateField
            label={t("lastDay")}
            required
            value={end}
            onChange={(value) => {
              setEnd(value);
              setError(null);
            }}
            placeholder={t("pickDate")}
            locale={intlLocale}
            doneLabel={tr("done")}
            minimumDate={(start && parseDateOnly(start)) || today}
            initialPickerDate={(start && parseDateOnly(start)) || undefined}
            error={errorText("end")}
          />
        ) : null}
        {partial && <View style={styles.actions}>
          <View style={styles.flex}>
            <TimeField label={t("startTime")} value={startTime} onChange={setStartTime} locale={intlLocale}
              placeholder={tr("pickTime")} doneLabel={tr("done")} minuteInterval={Number(startTime.slice(-2)) % 15 ? 1 : 15} />
          </View>
          <View style={styles.flex}>
            <TimeField label={t("endTime")} value={endTime} onChange={setEndTime} locale={intlLocale}
              placeholder={tr("pickTime")} doneLabel={tr("done")} minuteInterval={Number(endTime.slice(-2)) % 15 ? 1 : 15} />
          </View>
        </View>}
        {warning && <Callout tone={warning === "checking" ? "info" : "warning"}>{t(warning)}</Callout>}
        {failed && checkDates && <Button variant="soft" onPress={() => {
          void visits.refetch(); void exceptions.refetch();
        }}>{tr("retry")}</Button>}
        <TextArea
          label={t("reason")}
          value={reason}
          onChangeText={(value) => {
            setReason(value);
            if (error?.field === "reason") setError(null);
          }}
          placeholder={t("reasonPlaceholder")}
          maxLength={DAY_OFF_REASON_MAX}
          lines={2}
          counter={t("reasonCount", { count: reason.length, max: DAY_OFF_REASON_MAX })}
          error={errorText("reason")}
        />
        <Text size="2" color="muted">{t("immediate")}</Text>
      </ScrollView>
      <BottomBar safeArea={false}>
        <Button disabled={disabled} onPress={() => void submit()} loading={add.isPending}>
          {t(warning === "overlap" ? "saveAnyway" : "save")}
        </Button>
      </BottomBar>
    </>
  );
}

function HolidaysSheet({ onPick, daysOff, intlLocale }: {
  onPick: (draft: TimeOffDraft) => void; daysOff: DayOff[]; intlLocale: string;
}) {
  const t = useTranslations("mobile.availability.daysOff");
  const profile = useWelperProfile();
  const center = profile.data?.serviceArea?.centerAddress;
  const province = center?.stateProvince?.trim() || null;
  const country = center?.country?.trim() || "CA";
  const year = new Date().getFullYear();
  const enabled = !profile.isPending;
  const thisYear = useHolidays(province, year, { country, enabled });
  const nextYear = useHolidays(province, year + 1, { country, enabled });

  const todayIso = todayLocalIso();
  const rows = useMemo(
    () => holidayRows([...(thisYear.data ?? []), ...(nextYear.data ?? [])], daysOff, todayIso).filter(row => !row.dayOffId && row.date >= todayIso).slice(0, 15),
    [daysOff, nextYear.data, thisYear.data, todayIso],
  );
  const loading = profile.isPending || thisYear.isPending || nextYear.isPending;

  return (
    <ScrollView contentContainerStyle={styles.sheetContent}>
      <Text color="muted">{t("holidaysHelp")}</Text>
      {!province && !profile.isPending ? <Callout tone="info">{t("holidaysNational")}</Callout> : null}
      {loading ? (
        <ListSection>
          {[0, 1, 2, 3].map((i) => (
            <SkeletonListItem key={i} />
          ))}
        </ListSection>
      ) : thisYear.isError && nextYear.isError ? (
        <Callout tone="danger">{t("holidaysError")}</Callout>
      ) : rows.length === 0 ? (
        <Text color="muted">{t("holidaysEmpty")}</Text>
      ) : (
        <ListSection>
          {rows.map((row) => (
            <ListItem
              key={`${row.id}-${row.date}`}
              title={holidayName(row.name, intlLocale)}
              subtitle={formatRange({ start: row.date, end: row.end }, intlLocale)}
              onPress={() => onPick({ date: row.date, endDate: row.end, reason: holidayName(row.name, intlLocale) })}
            />
          ))}
        </ListSection>
      )}
    </ScrollView>
  );
}

function dayOffLabel(dayOff: DayOff, locale: string) {
  const hours = dayOff.startTime && dayOff.endTime && formatTimeRange(dayOff.startTime, dayOff.endTime, locale);
  return [formatRange(dayOff, locale), hours].filter(Boolean).join(" · ");
}

export function DaysOffSection({ calendarId, intlLocale, action, onAction }: {
  calendarId: string | null; intlLocale: string;
  action: TimeOffAction | null; onAction: (action: TimeOffAction | null) => void;
}) {
  const t = useTranslations("mobile.availability.daysOff");
  const tr = useTranslations("mobile.availability");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const exceptions = useAvailabilityExceptions(calendarId);
  const remove = useRemoveException();
  const [holidays, setHolidays] = useState(false);
  const todayIso = todayLocalIso();
  const daysOff = useMemo(() => upcomingDaysOff(exceptions.data, todayIso), [exceptions.data, todayIso]);

  const adding = action && !("removeId" in action) ? action : null;
  const removing = action && "removeId" in action ? daysOff.find(day => day.id === action.removeId) : null;
  function close() {
    setHolidays(false);
    onAction(null);
  }

  async function handleRemove(dayOff: DayOff) {
    if (remove.isPending) return;
    try {
      await remove.mutateAsync(dayOff.id);
      close();
      toast.show({ message: t("removed"), tone: "neutral" });
    } catch (error) {
      toast.show({ message: errorMessage(error, t("removeFailed")), tone: "danger" });
    }
  }

  return (
    <View style={styles.section}>
      <SectionHeader title={t("header")} />
      <Text size="2" color="muted">
        {t("subtitle")}
      </Text>
      {!calendarId ? (
        <Callout tone="info">{t("needsHours")}</Callout>
      ) : (
        <>
          {exceptions.isPending ? (
            <ListSection>
              <SkeletonListItem />
              <SkeletonListItem />
            </ListSection>
          ) : exceptions.isError ? (
            <>
              <Callout tone="danger">{t("loadError")}</Callout>
              <Button variant="soft" onPress={() => void exceptions.refetch()}>{tr("retry")}</Button>
            </>
          ) : (
            <ListSection footer={daysOff.length === 0 ? t("empty") : undefined}>
              {daysOff.map((dayOff) => {
                const range = dayOffLabel(dayOff, intlLocale);
                const count = dayCount(dayOff.start, dayOff.end);
                return (
                  <ListItem
                    key={dayOff.id}
                    icon="airplane-outline"
                    title={range}
                    subtitle={[count > 1 ? t("dayCount", { count }) : null, dayOff.reason].filter(Boolean).join(" · ") || undefined}
                    trailing={
                      <IconButton
                        icon="trash-outline"
                        accessibilityLabel={`${t("remove")}, ${range}`}
                        onPress={() => onAction({ removeId: dayOff.id })}
                      />
                    }
                    chevron={false}
                  />
                );
              })}
            </ListSection>
          )}
          <View style={styles.actions}>
            <Button disabled={!exceptions.data || exceptions.isError} variant="soft" style={styles.flex} onPress={() => onAction({})}>
              {t("add")}
            </Button>
            <Button disabled={!exceptions.data || exceptions.isError} variant="soft" color="neutral" style={styles.flex} onPress={() => setHolidays(true)}>
              {t("addHolidays")}
            </Button>
          </View>
          <Sheet visible={holidays || !!removing || !!adding} onClose={close} closeLabel={tr("cancel")}
            title={t(holidays ? "holidaysTitle" : removing ? "removeTitle" : "sheetTitle")}>
            {holidays ? (
              <HolidaysSheet daysOff={daysOff} intlLocale={intlLocale}
                onPick={draft => { setHolidays(false); onAction(draft); }} />
            ) : adding ? (
              <AddDayOffSheet initial={adding} calendarId={calendarId} intlLocale={intlLocale} onClose={close} />
            ) : removing ? (
              <View style={styles.sheetContent}>
                <Text>{dayOffLabel(removing, intlLocale)}</Text>
                {removing.reason && <Text color="muted">{removing.reason}</Text>}
                <Text>{t("removeMessage")}</Text>
                <Button color="danger" loading={remove.isPending} onPress={() => void handleRemove(removing)}>
                  {t("removeConfirm")}
                </Button>
              </View>
            ) : null}
          </Sheet>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACE["3"] },
  sheetContent: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  actions: { flexDirection: "row", gap: SPACE["3"] },
  flex: { flex: 1 },
});
