import { Pressable, StyleSheet, View } from "react-native";
import { Card, IconButton, RADIUS, SPACE, Text, TimeField, useTheme } from "@welpco/ui-native";
import {
  apiDayToUi, selectedPreset, toggleWeekday, WEEK_PRESETS, type WeeklyGroup,
} from "@welpco/domain";
import { useTranslations } from "@/i18n";
import { weekdayNames } from "@/features/welper/format";

const presets = Object.keys(WEEK_PRESETS) as (keyof typeof WEEK_PRESETS)[];

interface HoursCardProps {
  group: WeeklyGroup;
  index: number;
  locale: string;
  disabled: boolean;
  error: string | null;
  onChange: (patch: Partial<WeeklyGroup>) => void;
  onRemove: () => void;
}

export function HoursCard({ group, index, locale, disabled, error, onChange, onRemove }: HoursCardProps) {
  const t = useTranslations("mobile.availability");
  const { colors } = useTheme();
  const selected = selectedPreset(group.days);
  const names = weekdayNames(locale, "long");
  const short = weekdayNames(locale, "short");
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.presets, { backgroundColor: colors.roles.neutral[3] }]}>
          {presets.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: key === selected, disabled }}
              disabled={disabled}
              onPress={() => onChange({ days: [...WEEK_PRESETS[key]] })}
              style={[styles.preset, key === selected && { backgroundColor: colors.surface }]}
            >
              <Text size="1" weight="semibold" color={key === selected ? "primary" : "muted"}>
                {t(`presets.${key}`)}
              </Text>
            </Pressable>
          ))}
        </View>
        <IconButton icon="trash-outline" accessibilityLabel={t("removeRange", { number: index + 1 })}
          disabled={disabled} onPress={onRemove} />
      </View>
      <View style={styles.days}>
        {WEEK_PRESETS.everyDay.map((day) => {
          const active = group.days.includes(day);
          return (
            <Pressable
              key={day}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={names[apiDayToUi(day)]}
              accessibilityState={{ selected: active, disabled }}
              onPress={() => onChange({ days: toggleWeekday(group.days, day) })}
              style={[styles.day, {
                backgroundColor: active ? colors.roles.primary[9] : colors.surface,
                borderColor: active ? colors.roles.primary[9] : colors.borderStrong,
              }]}
            >
              <Text size="1" weight="semibold" adjustsFontSizeToFit numberOfLines={1}
                style={{ color: active ? colors.contrast.primary : colors.text }}>
                {short[apiDayToUi(day)]?.replace(/\.$/, "")}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.times}>
        {(["start", "end"] as const).map((key) => {
          const value = key === "start" ? group.startTime : group.endTime;
          return (
            <View style={styles.time} key={key}>
              <TimeField
                disabled={disabled}
                label={t(key)}
                value={value}
                onChange={(v) => onChange({ [key + "Time"]: key === "end" && v === "00:00" ? "24:00" : v })}
                placeholder={t("pickTime")}
                locale={locale}
                doneLabel={t("done")}
                minuteInterval={Number(value.slice(-2)) % 15 ? 1 : 15}
              />
            </View>
          );
        })}
      </View>
      {error ? <Text size="2" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">{error}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACE["3"] },
  head: { flexDirection: "row", alignItems: "center", gap: SPACE["1"] },
  presets: { flex: 1, flexDirection: "row", borderRadius: RADIUS.medium, padding: SPACE["1"] },
  preset: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 3, minHeight: 40, borderRadius: RADIUS.medium },
  days: { flexDirection: "row", gap: SPACE["1"] },
  day: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: RADIUS.medium, alignItems: "center", justifyContent: "center" },
  times: { flexDirection: "row", gap: SPACE["3"] },
  time: { flex: 1 },
});
