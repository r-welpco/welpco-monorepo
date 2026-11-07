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

export interface DateFieldProps {
  label: string;
  /** ISO date `YYYY-MM-DD`, or null when empty. */
  value: string | null;
  onChange: (value: string) => void;
  placeholder: string;
  /** BCP 47 locale for the displayed date, e.g. "en-CA" or "fr-CA". */
  locale: string;
  /** Label for the iOS sheet's confirm button. */
  doneLabel: string;
  minimumDate?: Date;
  maximumDate?: Date;
  /** Date shown when the picker opens with no value. */
  initialPickerDate?: Date;
  required?: boolean;
  helper?: string;
  error?: string | null;
  onBlur?: () => void;
}

/** Calendar date ↔ local Date at noon, so time zones never shift the day. */
function fromIso(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

function toIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function DateField({
  label,
  value,
  onChange,
  placeholder,
  locale,
  doneLabel,
  minimumDate,
  maximumDate,
  initialPickerDate,
  required,
  helper,
  error,
  onBlur,
}: DateFieldProps) {
  const { scheme } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState<Date | null>(null);

  const pickerStart = value ? fromIso(value) : (initialPickerDate ?? maximumDate ?? new Date());
  const display = useMemo(
    () =>
      value ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(fromIso(value)) : null,
    [locale, value],
  );

  function open() {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: pickerStart,
        mode: "date",
        minimumDate,
        maximumDate,
        onChange: (event: DateTimePickerEvent, date?: Date) => {
          if (event.type === "set" && date) onChange(toIso(date));
          onBlur?.();
        },
      });
    } else {
      setDraft(pickerStart);
      setIosOpen(true);
    }
  }

  function closeIos(commit: boolean) {
    if (commit && draft) onChange(toIso(draft));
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
        icon="calendar-outline"
        open={iosOpen}
        error={error}
        helper={helper}
        onPress={open}
      />

      {Platform.OS === "ios" ? (
        <Sheet visible={iosOpen} onClose={() => closeIos(true)} title={label} closeLabel={doneLabel}>
          <View style={styles.sheetBody}>
            <DateTimePicker
              value={draft ?? pickerStart}
              mode="date"
              display="spinner"
              locale={locale}
              minimumDate={minimumDate}
              maximumDate={maximumDate}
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
