import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { BottomBar, Button, Chip, PAGE_GUTTER, Sheet, SPACE, Text } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";

export interface CopySheetProps {
  /** Monday-first source day, or null when closed. */
  from: number | null;
  dayNames: string[];
  onClose: () => void;
  onCopy: (from: number, to: number[]) => void;
}

/** "Copy to…": pick the days that should get the source day's hours. */
export function CopySheet({ from, dayNames, onClose, onCopy }: CopySheetProps) {
  const t = useTranslations("mobile.availability");
  const locale = useLocale();
  const [picked, setPicked] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (from !== null) setPicked(new Set());
  }, [from]);

  const sourceName = from === null ? "" : (dayNames[from] ?? "");
  const toggle = (day: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });

  return (
    <Sheet visible={from !== null} onClose={onClose} title={t("copyTitle")} closeLabel={t("cancel")}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text color="muted">
          {t("copyMessage", { day: locale === "fr" ? sourceName.toLocaleLowerCase("fr") : sourceName })}
        </Text>
        <View style={styles.chips} accessibilityLabel={t("copyDaysLabel")}>
          {dayNames.map((name, day) =>
            day === from ? null : (
              <Chip key={name} label={name} selected={picked.has(day)} onPress={() => toggle(day)} />
            ),
          )}
        </View>
      </ScrollView>
      <BottomBar safeArea={false}>
        <Button
          disabled={picked.size === 0}
          onPress={() => {
            if (from === null) return;
            onCopy(from, [...picked]);
          }}
        >
          {t("copyConfirm")}
        </Button>
      </BottomBar>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
});
