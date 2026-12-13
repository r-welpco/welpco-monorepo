import { useMemo, useState } from "react";
import {
  Animated,
  FlatList,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import type { PublicPortfolioPhoto } from "@welpco/api-client";
import { DURATION, IconButton, PAGE_GUTTER, RADIUS, SPACE, Text, useReducedMotion, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

type Photo = PublicPortfolioPhoto & { url: string };

const GAP = SPACE["2"];
/** Drag distance that dismisses the viewer. */
const DISMISS_DISTANCE = 120;

interface ViewerProps {
  photos: Photo[];
  index: number;
  onClose: () => void;
}

/** Full-screen pager over the work photos: swipe sideways to browse, down (or close) to dismiss. */
function PhotoViewer({ photos, index, onClose }: ViewerProps) {
  const t = useTranslations("mobile.welper.photos");
  const tp = useTranslations("publicWelperProfile");
  const tc = useTranslations("mobile.shell.common");
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  // Mounted per opening (keyed by the tapped photo), so state starts fresh.
  const [current, setCurrent] = useState(index);
  const [dragY] = useState(() => new Animated.Value(0));

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderMove: (_, g) => dragY.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > DISMISS_DISTANCE || g.vy > 1.2) {
            onClose();
          } else {
            Animated.spring(dragY, { toValue: 0, useNativeDriver: true, friction: 7 }).start();
          }
        },
        onPanResponderTerminate: () =>
          Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [dragY, onClose],
  );

  const photo = photos[current];
  const fade = dragY.interpolate({ inputRange: [0, DISMISS_DISTANCE * 2], outputRange: [1, 0.3], extrapolate: "clamp" });

  return (
    <Modal visible animationType={reduced ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={[styles.viewer, { backgroundColor: colors.background }]}>
        <View style={styles.viewerBar}>
          <Text weight="medium" accessibilityLiveRegion="polite" style={styles.flex}>
            {t("counter", { current: current + 1, total: photos.length })}
          </Text>
          <IconButton icon="close" variant="soft" accessibilityLabel={tc("close")} onPress={onClose} />
        </View>
        <Animated.View
          style={[styles.flex, { opacity: fade, transform: [{ translateY: dragY }] }]}
          {...pan.panHandlers}
        >
          <FlatList
            data={photos}
            keyExtractor={(p) => p.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index: i }) => (
              <View style={[styles.page, { width }]}>
                <Image
                  source={{ uri: item.url }}
                  style={styles.flex}
                  contentFit="contain"
                  transition={reduced ? 0 : DURATION.fast}
                  accessibilityLabel={item.caption || tp("workPhotoAlt", { index: i + 1 })}
                />
              </View>
            )}
          />
        </Animated.View>
        {photo?.caption ? (
          <Text size="2" color="muted" align="center" style={styles.caption}>
            {photo.caption}
          </Text>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

/** Larger thumbnails on phones, a landscape crop for a single photo; tapping one opens the viewer. Hidden when empty. */
export function PhotoGallery({ photos }: { photos: PublicPortfolioPhoto[] | undefined }) {
  const tp = useTranslations("publicWelperProfile");
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const displayable = useMemo(
    () => (photos ?? []).filter((p): p is Photo => typeof p.url === "string" && p.url.length > 0),
    [photos],
  );
  if (displayable.length === 0) return null;
  const columns = Math.min(displayable.length, 2);
  const featureFirst = displayable.length % 2 === 1;
  const tile = width ? Math.floor((width - GAP * (columns - 1)) / columns) : 0;

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.grid}>
      {tile
        ? displayable.map((photo, i) => (
            <Pressable
              key={photo.id}
              onPress={() => setOpen(i)}
              accessibilityRole="imagebutton"
              accessibilityLabel={
                photo.caption ? tp("viewPhotoCaption", { caption: photo.caption }) : tp("viewWorkPhoto", { index: i + 1 })
              }
              style={({ pressed }) => [
                styles.thumb,
                featureFirst && i === 0 ? { width, height: width * 0.625 } : { width: tile, height: tile },
                { borderColor: colors.border, backgroundColor: colors.roles.neutral[3], opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Image source={{ uri: photo.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={reduced ? 0 : DURATION.fast} recyclingKey={photo.id} />
            </Pressable>
          ))
        : null}
      {open !== null ? (
        <PhotoViewer key={open} photos={displayable} index={open} onClose={() => setOpen(null)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  thumb: { borderWidth: 1, borderRadius: RADIUS.large, overflow: "hidden" },
  viewer: { flex: 1 },
  viewerBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: SPACE["2"],
  },
  page: { flex: 1, paddingVertical: SPACE["2"] },
  caption: { paddingHorizontal: PAGE_GUTTER, paddingVertical: SPACE["3"] },
});
