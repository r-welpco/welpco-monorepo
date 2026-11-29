import { useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER } from "../theme/tokens";
import { FieldShell } from "./field-shell";
import { PickerTrigger } from "./picker-trigger";
import { Sheet } from "./sheet";

export type MinuteInterval = 1 | 5 | 10 | 15 | 20 | 30;

export interface TimeFieldProps {
  label: string;
  /** 24-hour `HH:mm`, or null when empty. */
  value: string | null;
  onChange: (value: string) => void;
  placeholder: string;
  /** BCP 47 locale: drives 12/24-hour display, e.g. "en-CA" → "2:30 p.m.", "fr-CA" → "14 h 30". */
  locale: string;
  /** Label for the iOS sheet's confirm button. */
  doneLabel: string;
  /** Minute steps (default 15). Picked values are snapped to this grid. */
  minuteInterval?: MinuteInterval;
  /** `HH:mm` shown when the picker opens with no value (default "09:00"). */
  initialPickerTime?: string;
  required?: boolean;
  helper?: string;
  error?: string | null;
  disabled?: boolean;
  onBlur?: () => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `HH:mm` → today's local Date at that time (only hours/minutes matter). */
function fromHHmm(value: string): Date {
  const [h, m] = value.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

/** Date → `HH:mm`, snapped to the nearest `interval` minutes. */
function toHHmm(date: Date, interval: number): string {
  const total = date.getHours() * 60 + date.getMinutes();
  const snapped = (Math.round(total / interval) * interval) % (24 * 60);
  return `${pad(Math.floor(snapped / 60))}:${pad(snapped % 60)}`;
}

function uses24Hour(locale: string): boolean {
  try {
    const { hourCycle, hour12 } = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions();
    if (hourCycle) return hourCycle === "h23" || hourCycle === "h24";
    return hour12 === false;
  } catch {
    return false;
  }
}

/** Time-of-day picker field; same shape and behavior as `DateField`. */
export function TimeField({
  label,
  value,
  onChange,
  placeholder,
  locale,
  doneLabel,
  minuteInterval = 15,
  initialPickerTime = "09:00",
  required,
  helper,
  error,
  disabled,
  onBlur,
}: TimeFieldProps) {
  const { scheme } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState<Date | null>(null);

  const pickerStart = fromHHmm(value ?? initialPickerTime);
  const display = useMemo(
    () =>
      value
        ? new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(fromHHmm(value))
        : null,
    [locale, value],
  );

  function open() {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: pickerStart,
        mode: "time",
        is24Hour: uses24Hour(locale),
        minuteInterval,
        onChange: (event: DateTimePickerEvent, date?: Date) => {
          if (event.type === "set" && date) onChange(toHHmm(date, minuteInterval));
          onBlur?.();
        },
      });
    } else {
      setDraft(pickerStart);
      setIosOpen(true);
    }
  }

  function closeIos(commit: boolean) {
    if (commit && draft) onChange(toHHmm(draft, minuteInterval));
    setIosOpen(false);
    onBlur?.();
  }

  return (
    <FieldShell label={label} required={required} helper={helper} error={error}>
      <PickerTrigger
        label={label}
        required={required}
        display={display}
        placeholder={placeholder}
        icon="time-outline"
        open={iosOpen}
        error={error}
        helper={helper}
        disabled={disabled}
        onPress={open}
      />

      {Platform.OS === "ios" ? (
        <Sheet visible={iosOpen} onClose={() => closeIos(true)} title={label} closeLabel={doneLabel}>
          <View style={styles.sheetBody}>
            <DateTimePicker
              value={draft ?? pickerStart}
              mode="time"
              display="spinner"
              locale={locale}
              minuteInterval={minuteInterval}
              themeVariant={scheme}
              onChange={(_e: DateTimePickerEvent, date?: Date) => date && setDraft(date)}
            />
          </View>
        </Sheet>
      ) : null}
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  sheetBody: { padding: PAGE_GUTTER, alignItems: "center" },
});
