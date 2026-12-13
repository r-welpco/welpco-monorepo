import { memo, type Dispatch } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Button, Card, Icon, IconButton, SPACE, Text, TimeField, Toggle, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { formatTimeRange } from "@/features/welper/format";
import type { DayDraft, SlotError, WeekAction } from "./draft";

export interface DayCardProps {
  day: number;
  name: string;
  draft: DayDraft;
  errors: Record<string, SlotError>;
  intlLocale: string;
  dispatch: Dispatch<WeekAction>;
  onCopy: (day: number) => void;
}

/** One weekday: available switch, its time slots, add and copy. */
export const DayCard = memo(function DayCard({ day, name, draft, errors, intlLocale, dispatch, onCopy }: DayCardProps) {
  const t = useTranslations("mobile.availability");
  const { colors } = useTheme();
  const open = draft.slots.length > 0;
  const summary = open
    ? draft.slots.map((slot) => formatTimeRange(slot.start, slot.end, intlLocale)).join(", ")
    : t("unavailable");

  function toggle(next: boolean) {
    Haptics.selectionAsync().catch(() => {});
    dispatch({ type: "toggleDay", day, open: next });
  }

  return (
    <Card style={[styles.card, open && { borderColor: colors.roles.primary[6] }]}>
      {/* The whole header toggles the day: a larger target than the switch alone. */}
      <Pressable
        style={styles.header}
        onPress={() => toggle(!open)}
        accessibilityRole="switch"
        accessibilityState={{ checked: open }}
        accessibilityLabel={name}
        accessibilityHint={t("dayToggle")}
      >
        <View style={styles.flex}>
          <Text weight="semibold" color={open ? "primary" : "default"} accessibilityRole="header">
            {name}
          </Text>
          {!open ? (
            <Text size="2" color="muted">
              {summary}
            </Text>
          ) : null}
        </View>
        <Toggle
          value={open}
          onValueChange={toggle}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          accessibilityLabel=""
        />
      </Pressable>

      {draft.slots.map((slot) => {
        const error = errors[slot.key];
        return (
          <View key={slot.key} style={styles.slot}>
            <View style={styles.slotRow}>
              <View style={styles.time}>
                <TimeField
                  label={t("start")}
                  value={slot.start}
                  onChange={(value) => dispatch({ type: "setTime", day, key: slot.key, field: "start", value })}
                  placeholder={t("pickTime")}
                  locale={intlLocale}
                  doneLabel={t("done")}
                  minuteInterval={15}
                />
              </View>
              <View style={styles.time}>
                <TimeField
                  label={t("end")}
                  value={slot.end}
                  onChange={(value) => dispatch({ type: "setTime", day, key: slot.key, field: "end", value })}
                  placeholder={t("pickTime")}
                  locale={intlLocale}
                  doneLabel={t("done")}
                  minuteInterval={15}
                  initialPickerTime="17:00"
                />
              </View>
              <IconButton
                icon="trash-outline"
                accessibilityLabel={`${t("removeSlot")}, ${name} ${formatTimeRange(slot.start, slot.end, intlLocale)}`}
                onPress={() => dispatch({ type: "removeSlot", day, key: slot.key })}
                style={styles.remove}
              />
            </View>
            {error ? (
              <View style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
                <Icon name="alert-circle" size={16} color="danger" />
                <Text size="2" color="danger" style={styles.flex}>
                  {t(`errors.${error}`)}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}

      {open ? (
        <View style={styles.actions}>
          <Button variant="ghost" size="2" onPress={() => dispatch({ type: "addSlot", day })}>
            {t("addSlot")}
          </Button>
          <Button variant="ghost" size="2" color="neutral" onPress={() => onCopy(day)}>
            {t("copy")}
          </Button>
        </View>
      ) : null}
    </Card>
  );
});

const styles = StyleSheet.create({
  card: { gap: SPACE["3"] },
  header: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], minHeight: 44 },
  flex: { flex: 1 },
  slot: { gap: SPACE["2"] },
  time: { flexGrow: 1, flexBasis: 108 },
  slotRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: SPACE["2"] },
  remove: { marginBottom: 2 },
  error: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"], marginHorizontal: -SPACE["2"] },
});
