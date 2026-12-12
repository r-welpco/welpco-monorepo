import { StyleSheet, View } from "react-native";
import { parseDateOnly } from "@welpco/domain";
import { Chip, ChipRow, DateField, Icon, SPACE, Text } from "@welpco/ui-native";
import { useBookingFlow } from "@/features/booking/booking-flow";
import type { RepeatEnds, RepeatEvery } from "@/features/booking/draft";
import { useDateLocale } from "@/features/booking/format";
import { earliestRepeatEnd, isRepeating, repeatEndProblem } from "@/features/booking/repeat";
import { useTranslations } from "@/i18n";

const EVERY: { value: RepeatEvery; label: "once" | "weekly" | "biweekly" }[] = [
  { value: "none", label: "once" },
  { value: "1", label: "weekly" },
  { value: "2", label: "biweekly" },
];
const COUNTS: RepeatEnds[] = ["4", "8", "12"];

/** "When" step: one time, every week or every two weeks, and when the series ends. */
export function RepeatSection({ showErrors }: { showErrors: boolean }) {
  const t = useTranslations("mobile.booking.repeat");
  const tc = useTranslations("mobile.shell.common");
  const dateLocale = useDateLocale();
  const { draft, dispatch, welperName } = useBookingFlow();
  const repeating = isRepeating(draft);
  const problem = repeatEndProblem(draft);
  const earliest = parseDateOnly(earliestRepeatEnd(draft) ?? "") ?? undefined;

  return (
    <View style={styles.root}>
      <Text weight="semibold" accessibilityRole="header">
        {t("title")}
      </Text>
      <ChipRow bleed={false} accessibilityLabel={t("title")}>
        {EVERY.map((option) => (
          <Chip
            key={option.value}
            label={t(option.label)}
            selected={draft.repeatEvery === option.value}
            onPress={() => dispatch({ type: "setRepeatEvery", every: option.value })}
          />
        ))}
      </ChipRow>

      {repeating ? (
        <>
          <Text weight="semibold" accessibilityRole="header">
            {t("endsTitle")}
          </Text>
          <ChipRow bleed={false} accessibilityLabel={t("endsTitle")}>
            <Chip
              label={t("endsOpen")}
              selected={draft.repeatEnds === "open"}
              onPress={() => dispatch({ type: "setRepeatEnds", ends: "open" })}
            />
            {COUNTS.map((count) => (
              <Chip
                key={count}
                label={t("endsAfter", { count: Number(count) })}
                selected={draft.repeatEnds === count}
                onPress={() => dispatch({ type: "setRepeatEnds", ends: count })}
              />
            ))}
            <Chip
              label={t("endsOnDate")}
              selected={draft.repeatEnds === "date"}
              onPress={() => dispatch({ type: "setRepeatEnds", ends: "date" })}
            />
          </ChipRow>

          {draft.repeatEnds === "date" ? (
            <DateField
              label={t("endDateLabel")}
              required
              value={draft.repeatEndDate}
              onChange={(date) => dispatch({ type: "setRepeatEndDate", date })}
              placeholder={t("endDatePlaceholder")}
              locale={dateLocale}
              doneLabel={tc("done")}
              minimumDate={earliest}
              initialPickerDate={earliest}
              error={
                problem === "tooSoon"
                  ? t("endDateTooSoon")
                  : problem === "missing" && showErrors
                    ? t("endDateMissing")
                    : undefined
              }
            />
          ) : null}

          <View style={styles.notes}>
            {[t("noteAccept", { name: welperName }), t("noteCharge"), t("noteStop")].map((note) => (
              <View key={note} style={styles.note}>
                <Icon name="information-circle-outline" size={16} color="muted" />
                <Text size="2" color="muted" style={styles.flex}>
                  {note}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACE["3"] },
  notes: { gap: SPACE["2"] },
  note: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"] },
  flex: { flex: 1 },
});
