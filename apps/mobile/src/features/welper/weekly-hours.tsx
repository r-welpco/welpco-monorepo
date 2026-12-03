import { StyleSheet, View } from "react-native";
import type { WeeklyAvailabilitySummary } from "@welpco/api-client";
import { Badge, Card, Icon, ListSection, SPACE, Text } from "@welpco/ui-native";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { formatTimeRange, mondayFirstIndex, weekdayNames } from "./format";

/**
 * The welper's week, Monday → Sunday, with hours per day and today marked.
 * Ad-hoc welpers have no fixed hours; customers request a time instead.
 */
export function WeeklyHours({ availability }: { availability: WeeklyAvailabilitySummary | null | undefined }) {
  const t = useTranslations("mobile.welper.hours");
  const tav = useTranslations("dashboard.welperAvailabilityDisplay");
  const locale = useLocale();
  const timeLocale = dateLocale(locale);

  if (!availability || availability.adHocOnly) {
    return (
      <Card style={styles.adHoc}>
        <Icon name="chatbubbles-outline" size={22} color="primary" />
        <View style={styles.flex}>
          <Text weight="medium">{tav("adHocOnly")}</Text>
          <Text size="2" color="muted">
            {t("adHocMessage")}
          </Text>
        </View>
      </Card>
    );
  }

  const names = weekdayNames(timeLocale, "long");
  const today = mondayFirstIndex(new Date());
  const days = availability.days ?? [];
  const schedule = availability.schedule ?? [];
  if (!days.some(Boolean) && !schedule.some((d) => d?.slots?.length)) {
    return (
      <Text size="2" color="muted">
        {tav("noSlots")}
      </Text>
    );
  }

  return (
    <ListSection>
      {names.map((name, i) => {
        const slots = schedule[i]?.slots ?? [];
        const ranges = slots.map((slot) => formatTimeRange(slot.startTime, slot.endTime, timeLocale));
        const open = ranges.length > 0 || days[i] === true;
        const value = ranges.length ? ranges.join(", ") : open ? tav("noSlots") : t("unavailable");
        const isToday = i === today;
        return (
          <View
            key={name}
            style={styles.row}
            accessible
            accessibilityLabel={`${name}${isToday ? `, ${t("today")}` : ""}: ${value}`}
          >
            <View style={styles.day}>
              <Text weight={isToday ? "semibold" : "medium"} color={open ? "default" : "muted"}>
                {name}
              </Text>
              {isToday ? (
                <Badge size="1" tone="info">
                  {t("today")}
                </Badge>
              ) : null}
            </View>
            <View style={styles.slots}>
              {ranges.length ? (
                ranges.map((range) => (
                  <Text key={range} size="2" align="right" style={styles.tabular}>
                    {range}
                  </Text>
                ))
              ) : (
                <Text size="2" color="muted" align="right">
                  {open ? tav("noSlots") : t("unavailable")}
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  adHoc: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["3"] },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACE["3"],
    paddingHorizontal: SPACE["4"],
    paddingVertical: SPACE["3"],
    minHeight: 48,
  },
  day: { flex: 1, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"] },
  slots: { alignItems: "flex-end", gap: 2, flexShrink: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
});
