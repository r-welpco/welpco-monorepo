import { useState } from "react";
import { FlatList, Modal, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { IconButton, SPACE, Text } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

export interface PhotoViewerProps {
  uris: readonly string[];
  /** Index to open at; null hides the viewer. */
  index: number | null;
  onClose: () => void;
}

/** Full-screen photo pager on black (photos read best on a dark field in both themes). */
export function PhotoViewer({ uris, index, onClose }: PhotoViewerProps) {
  const t = useTranslations("mobile.bookings.photoViewer");
  const { width, height } = useWindowDimensions();
  // A Modal renders outside the app's safe-area provider, so a SafeAreaView in it
  // gets no insets and the close button lands under the status bar, where iOS
  // swallows taps. The insets read here, in the app tree, are the real ones.
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index ?? 0);

  return (
    <Modal
      visible={index !== null}
      onRequestClose={onClose}
      animationType="fade"
      transparent
      statusBarTranslucent
      onShow={() => setCurrent(index ?? 0)}
    >
      <View style={styles.backdrop}>
        <FlatList
          data={uris}
          horizontal
          pagingEnabled
          initialScrollIndex={index ?? 0}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(uri, i) => `${i}-${uri}`}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item, index: i }) => (
            <Image
              source={{ uri: item }}
              style={{ width, height }}
              contentFit="contain"
              accessibilityLabel={t("position", { index: i + 1, count: uris.length })}
            />
          )}
        />
        <View style={[styles.chrome, { paddingTop: insets.top, paddingBottom: insets.bottom }]} pointerEvents="box-none">
          <View style={styles.bar} pointerEvents="box-none">
            <IconButton icon="close" variant="overlay" accessibilityLabel={t("close")} onPress={onClose} />
            {uris.length > 1 ? (
              <Text size="2" weight="medium" style={styles.counter}>
                {t("position", { index: current + 1, count: uris.length })}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Intentionally black regardless of theme: a photo viewer, not app chrome.
  backdrop: { flex: 1, backgroundColor: "#000000" },
  chrome: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACE["4"],
    paddingTop: SPACE["2"],
  },
  counter: { color: "#ffffff" },
});
