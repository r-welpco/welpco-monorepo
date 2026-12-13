import { StyleSheet, View } from "react-native";
import { PhotoAddTile, PhotoTile, SPACE, Text } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { MAX_EVIDENCE, type EvidenceItem } from "./evidence-queue";

/** The photo grid for evidence (dispute report, service receipt). */
export function EvidencePhotos({
  title,
  description,
  items,
  onAdd,
  onRemove,
  onRetry,
}: {
  title: string;
  description: string;
  items: readonly EvidenceItem[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  const tPhotos = useTranslations("mobile.dispute.photos");
  const count = items.length;
  return (
    <View style={styles.group}>
      <Text weight="semibold" accessibilityRole="header">
        {title}
      </Text>
      <Text size="2" color="muted">
        {description}
      </Text>
      <View style={styles.photos}>
        {items.map((item, index) => (
          <PhotoTile
            key={item.id}
            uri={item.uri}
            status={item.status === "error" ? "error" : item.status === "uploaded" ? "idle" : "uploading"}
            accessibilityLabel={
              item.status === "uploaded" || item.status === "error"
                ? tPhotos("photoLabel", { index: index + 1, count })
                : tPhotos("uploadingLabel", { index: index + 1, count })
            }
            onRemove={() => onRemove(item.id)}
            removeLabel={tPhotos("remove", { index: index + 1 })}
            onRetry={() => onRetry(item.id)}
            retryLabel={item.status === "error" ? tPhotos("retry") : undefined}
          />
        ))}
        {count < MAX_EVIDENCE ? (
          <PhotoAddTile
            label={count === 0 ? tPhotos("add") : tPhotos("addCount", { count, max: MAX_EVIDENCE })}
            onPress={onAdd}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE["2"] },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["3"] },
});
