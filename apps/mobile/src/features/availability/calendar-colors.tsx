import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveCalendarPalette } from "@welpco/api-client/services/profile-service";
import { calendarColors, calendarKinds, paletteNames, type CalendarPalette } from "@welpco/domain";
import { Button, Icon, IconButton, PAGE_GUTTER, RADIUS, Sheet, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

export function CalendarColors({ saved, draft, setDraft, queryKey }: {
  saved: CalendarPalette;
  draft: CalendarPalette | null;
  setDraft: (name: CalendarPalette | null) => void;
  queryKey: readonly string[];
}) {
  const t = useTranslations("mobile.availability");
  const { scheme, colors } = useTheme();
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: saveCalendarPalette,
    onSuccess: (name) => {
      client.setQueryData(queryKey, name);
      setDraft(null);
    },
  });
  const name = draft ?? saved;
  const selected = calendarColors(name, scheme === "dark");

  function close() {
    if (save.isPending) return;
    setDraft(null);
    save.reset();
  }

  return <>
    <IconButton icon="color-palette-outline" variant="surface" accessibilityLabel={t("palette.title") + ", " + t(`palette.${name}`)}
      onPress={() => setDraft(saved)} />
    {draft && <Sheet visible title={t("palette.title")} closeLabel={t("cancel")} onClose={close}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.grid}>
          {paletteNames.map((id) => {
            const tones = calendarColors(id, scheme === "dark");
            const active = id === name;
            const sample = (kind: typeof calendarKinds[number]) =>
              <View style={[styles.block, { backgroundColor: tones[kind].background, borderColor: tones[kind].accent }]} />;
            return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: active }}
              disabled={save.isPending} onPress={() => setDraft(id)}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: active ? colors.roles.primary[9] : colors.borderStrong }]}>
              <View style={styles.sample} accessible={false}>
                <View style={styles.stack}>{sample("working")}{sample("off")}</View>
                {sample("booked")}{sample("pending")}
              </View>
              <View style={styles.row}>
                <Text weight="semibold" size="2">{t(`palette.${id}`)}</Text>
                {active && <Icon name="checkmark-circle" color="primary" size={18} />}
              </View>
            </Pressable>;
          })}
        </View>
        <View style={styles.grid}>
          {calendarKinds.map(kind => <View key={kind} style={[styles.status, {
            backgroundColor: selected[kind].background, borderColor: selected[kind].accent,
          }]}>
            <Text weight="semibold" size="2" style={{ color: selected[kind].text }}>{t(`grid.${kind}`)}</Text>
          </View>)}
        </View>
        {save.isError && <Text color="danger" accessibilityRole="alert">{t("palette.error")}</Text>}
        <Button loading={save.isPending} onPress={() => name === saved ? close() : save.mutate(name)}>
          {t("palette.done")}
        </Button>
        <Button variant="ghost" disabled={save.isPending || name === "classic"} onPress={() => setDraft("classic")}>
          {t("palette.reset")}
        </Button>
      </ScrollView>
    </Sheet>}
  </>;
}

const styles = StyleSheet.create({
  content: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  card: { width: "48%", flexGrow: 1, padding: SPACE["3"], gap: SPACE["2"], borderWidth: 2, borderRadius: RADIUS.medium },
  sample: { flexDirection: "row", gap: SPACE["1"], height: 52 },
  stack: { flex: 1, gap: SPACE["1"] },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  block: { flex: 1, borderLeftWidth: 3, borderRadius: RADIUS.small },
  status: { width: "48%", flexGrow: 1, borderLeftWidth: 3, borderRadius: RADIUS.small, padding: SPACE["2"] },
});
