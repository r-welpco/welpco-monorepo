import { formatTimeRange } from "@/features/booking/format";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Switch, View } from "react-native";
import * as Haptics from "expo-haptics";
import { parseDateOnly, todayLocalIso } from "@welpco/domain";
import {
  BottomBar,
  Button,
  Callout,
  confirmAction,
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
  useTheme,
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
  visible: boolean;
  calendarId: string;
  intlLocale: string;
  onClose: () => void;
}

function AddDayOffSheet({ visible, calendarId, intlLocale, onClose }: AddDayOffSheetProps) {
  const t = useTranslations("mobile.availability.daysOff");
  const tr = useTranslations("mobile.availability");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const add = useAddException();
  const [kind, setKind] = useState<"single" | "range">("single");
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<DayOffError | null>(null);

  useEffect(() => {
    if (!visible) return;
    setKind("single");
    setStart(null);
    setEnd(null);
    setReason("");
    setError(null);
  }, [visible]);

  const today = parseDateOnly(todayLocalIso()) ?? new Date();
  const range = kind === "range";
  const errorText = (field: DayOffError["field"]) =>
    error?.field === field ? t(`errors.${error.code}`, { max: DAY_OFF_REASON_MAX }) : undefined;

  async function submit() {
    const problem = validateDayOff({ start, end: range ? end : null, reason }, range);
    setError(problem);
    if (problem || !start) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    try {
      await add.mutateAsync({ calendarId, date: start, endDate: range ? end : null, reason });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("added"), tone: "success", icon: "checkmark-circle" });
      onClose();
    } catch (err) {
      if (handleGuard(err)) return;
      toast.show({ message: errorMessage(err, t("addFailed")), tone: "danger" });
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={t("sheetTitle")} closeLabel={tr("cancel")}>
      <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
        <SegmentedControl<"single" | "range">
          accessibilityLabel={t("kindLabel")}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setError(null);
          }}
          segments={[
            { value: "single", label: t("single") },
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
      </ScrollView>
      <BottomBar safeArea={false}>
        <Button onPress={() => void submit()} loading={add.isPending}>
          {t("save")}
        </Button>
      </BottomBar>
    </Sheet>
  );
}

interface HolidaysSheetProps {
  visible: boolean;
  calendarId: string;
  daysOff: DayOff[];
  intlLocale: string;
  onClose: () => void;
}

function HolidaysSheet({ visible, calendarId, daysOff, intlLocale, onClose }: HolidaysSheetProps) {
  const t = useTranslations("mobile.availability.daysOff");
  const tr = useTranslations("mobile.availability");
  const { colors } = useTheme();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const profile = useWelperProfile();
  const add = useAddException();
  const remove = useRemoveException();
  const [busy, setBusy] = useState<string | null>(null);

  const center = profile.data?.serviceArea?.centerAddress;
  const province = center?.stateProvince?.trim() || null;
  const country = center?.country?.trim() || "CA";
  const year = new Date().getFullYear();
  const enabled = visible && !profile.isPending;
  const thisYear = useHolidays(province, year, { country, enabled });
  const nextYear = useHolidays(province, year + 1, { country, enabled });

  const todayIso = todayLocalIso();
  const rows = useMemo(
    () => holidayRows([...(thisYear.data ?? []), ...(nextYear.data ?? [])], daysOff, todayIso).slice(0, 15),
    [daysOff, nextYear.data, thisYear.data, todayIso],
  );
  const loading = enabled && (thisYear.isPending || nextYear.isPending);

  async function toggle(row: (typeof rows)[number], on: boolean) {
    setBusy(row.id);
    Haptics.selectionAsync().catch(() => {});
    try {
      if (on) {
        await add.mutateAsync({ calendarId, date: row.date, endDate: row.end, reason: row.name });
        toast.show({ message: t("holidayAdded"), tone: "success" });
      } else if (row.dayOffId) {
        await remove.mutateAsync(row.dayOffId);
        toast.show({ message: t("holidayRemoved"), tone: "neutral" });
      }
    } catch (error) {
      toast.show({ message: errorMessage(error, t("holidayFailed")), tone: "danger" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={t("holidaysTitle")} closeLabel={tr("done")}>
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
                title={row.name}
                subtitle={formatRange({ start: row.date, end: row.end }, intlLocale)}
                trailing={
                  <Switch
                    value={!!row.dayOffId}
                    disabled={busy !== null}
                    onValueChange={(on) => void toggle(row, on)}
                    accessibilityLabel={row.name}
                    trackColor={{ true: colors.roles.primary[9], false: colors.roles.neutral[6] }}
                    ios_backgroundColor={colors.roles.neutral[6]}
                  />
                }
              />
            ))}
          </ListSection>
        )}
      </ScrollView>
    </Sheet>
  );
}

/**
 * Days off (W-D4): upcoming blocked dates with remove, plus sheets to add one
 * (single day or range) and to toggle provincial holidays. Needs a saved
 * schedule with at least one slot (the calendar row the BFF attaches them to).
 */
export function DaysOffSection({ calendarId, intlLocale }: { calendarId: string | null; intlLocale: string }) {
  const t = useTranslations("mobile.availability.daysOff");
  const tr = useTranslations("mobile.availability");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const exceptions = useAvailabilityExceptions(calendarId);
  const remove = useRemoveException();
  const [sheet, setSheet] = useState<"add" | "holidays" | null>(null);
  const todayIso = todayLocalIso();
  const daysOff = useMemo(() => upcomingDaysOff(exceptions.data, todayIso), [exceptions.data, todayIso]);

  async function handleRemove(dayOff: DayOff) {
    const ok = await confirmAction({
      title: t("removeTitle"),
      message: t("removeMessage"),
      confirmLabel: t("removeConfirm"),
      cancelLabel: tr("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(dayOff.id);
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
          ) : exceptions.isError && !exceptions.data ? (
            <Callout tone="danger">{t("loadError")}</Callout>
          ) : (
            <ListSection footer={daysOff.length === 0 ? t("empty") : undefined}>
              {daysOff.map((dayOff) => {
                const range = [formatRange(dayOff, intlLocale), dayOff.startTime && dayOff.endTime && formatTimeRange(dayOff.startTime, dayOff.endTime, intlLocale)].filter(Boolean).join(" · ");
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
                        onPress={() => void handleRemove(dayOff)}
                      />
                    }
                    chevron={false}
                  />
                );
              })}
            </ListSection>
          )}
          <View style={styles.actions}>
            <Button variant="soft" style={styles.flex} onPress={() => setSheet("add")}>
              {t("add")}
            </Button>
            <Button variant="soft" color="neutral" style={styles.flex} onPress={() => setSheet("holidays")}>
              {t("addHolidays")}
            </Button>
          </View>
          <AddDayOffSheet
            visible={sheet === "add"}
            calendarId={calendarId}
            intlLocale={intlLocale}
            onClose={() => setSheet(null)}
          />
          <HolidaysSheet
            visible={sheet === "holidays"}
            calendarId={calendarId}
            daysOff={daysOff}
            intlLocale={intlLocale}
            onClose={() => setSheet(null)}
          />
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
