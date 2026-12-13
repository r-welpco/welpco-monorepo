import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { DURATION, ListItem, ListSection, RADIUS, SPACE, Text, useReducedMotion, useTheme } from "@welpco/ui-native";
import type { DisputeItem } from "@welpco/api-client/services/dispute-service";
import { PhotoViewer } from "@/features/bookings/photo-viewer";
import { openInAppBrowser } from "@/features/welper-home/in-app-browser";
import { useTranslations } from "@/i18n";
import { evidenceView } from "./evidence-view";

const THUMB = 96;

/**
 * The files on a report or on its answer: photos in a grid that opens the
 * full-screen viewer, other files as rows that open in the in-app browser.
 * Renders nothing when there are no files.
 */
export function EvidenceFiles({ evidence }: { evidence: DisputeItem["evidence"] }) {
  const t = useTranslations("mobile.dispute.detail");
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const view = useMemo(() => evidenceView(evidence), [evidence]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (view.photos.length === 0 && view.files.length === 0 && view.unavailable === 0) return null;

  return (
    <View style={styles.block}>
      {view.photos.length > 0 ? (
        <View style={styles.grid}>
          {view.photos.map((uri, index) => (
            <Pressable
              key={uri}
              onPress={() => setViewerIndex(index)}
              accessibilityRole="imagebutton"
              accessibilityLabel={t("photoLabel", { index: index + 1, count: view.photos.length })}
              style={({ pressed }) => [
                styles.thumb,
                { borderColor: colors.border, backgroundColor: colors.roles.neutral[4], opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={reduced ? 0 : DURATION.fast} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {view.files.length > 0 ? (
        <ListSection>
          {view.files.map((file) => (
            <ListItem
              key={file.url}
              icon="document-text-outline"
              title={t("attachment", { index: file.index })}
              onPress={() => void openInAppBrowser(file.url, { tint: colors.roles.primary[11] })}
            />
          ))}
        </ListSection>
      ) : null}
      {view.unavailable > 0 ? (
        <Text size="2" color="muted">
          {t("unavailable", { count: view.unavailable })}
        </Text>
      ) : null}
      <PhotoViewer uris={view.photos} index={viewerIndex} onClose={() => setViewerIndex(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACE["3"] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  thumb: { width: THUMB, height: THUMB, borderRadius: RADIUS.medium, overflow: "hidden", borderWidth: 1 },
});
