import { useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Button, Heading, Icon, PAGE_GUTTER, RADIUS, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { markOnboardingSeen } from "./onboarding-store";
import { isLastStep, pageForOffset, TOUR_ART, TOUR_STEPS, type TourStep } from "./tour";

function TourArt({ step }: { step: TourStep }) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const art = TOUR_ART[step];
  return (
    <View style={[styles.art, { backgroundColor: primary[3] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.ring, { borderColor: primary[6] }]} />
      <View style={[styles.halo, { backgroundColor: primary[5] }]} />
      <View style={[styles.disc, { backgroundColor: primary[9] }]}>
        <Icon name={art.icon} size={44} color={colors.contrast.primary} />
      </View>
      <View style={[styles.accent, styles.accentTop, { backgroundColor: colors.surface }]}>
        <Icon name={art.accents[0]} size={22} color={primary[11]} />
      </View>
      <View style={[styles.accent, styles.accentBottom, { backgroundColor: colors.surface }]}>
        <Icon name={art.accents[1]} size={22} color={primary[11]} />
      </View>
    </View>
  );
}

/** Four swipeable pages with Next and Skip; ends in guest browsing or sign-in. */
export function TourScreen() {
  const t = useTranslations("mobile.onboarding.tour");
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const last = isLastStep(index);

  const finish = (path: "/guest" | "/login") => {
    markOnboardingSeen();
    if (path === "/guest") router.replace("/guest");
    else router.push("/login");
  };

  const goTo = (next: number) => {
    scroller.current?.scrollTo({ x: next * width, animated: true });
    setIndex(next);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const onSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(pageForOffset(event.nativeEvent.contentOffset.x, width));

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom + SPACE["4"] }]}>
      <View style={styles.topBar}>
        {last ? null : (
          <Button variant="ghost" size="2" onPress={() => finish("/guest")}>
            {t("skip")}
          </Button>
        )}
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onSettled}
        style={styles.pager}
      >
        {TOUR_STEPS.map((step) => (
          <View key={step} style={[styles.page, { width }]}>
            <TourArt step={step} />
            <View style={styles.copy}>
              <Heading size="7">{t(`steps.${step}.title`)}</Heading>
              <Text size="4" color="muted">
                {t(`steps.${step}.body`)}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.bottom}>
        <View
          style={styles.dots}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t("progress", { current: index + 1, total: TOUR_STEPS.length })}
        >
          {TOUR_STEPS.map((step, i) => (
            <View
              key={step}
              style={[styles.dot, i === index ? styles.dotActive : null, { backgroundColor: i === index ? colors.roles.primary[9] : colors.roles.neutral[7] }]}
            />
          ))}
        </View>
        {last ? (
          <View style={styles.actions}>
            <Button onPress={() => finish("/guest")}>{t("start")}</Button>
            <Button variant="outline" onPress={() => finish("/login")}>
              {t("haveAccount")}
            </Button>
          </View>
        ) : (
          <Button onPress={() => goTo(index + 1)}>{t("next")}</Button>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { minHeight: 48, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", paddingHorizontal: PAGE_GUTTER },
  pager: { flex: 1 },
  // Top-aligned so the artwork doesn't jump when the copy length changes between pages.
  page: { paddingHorizontal: PAGE_GUTTER, paddingTop: SPACE["5"], gap: SPACE["6"] },
  copy: { gap: SPACE["3"] },
  art: { height: 280, borderRadius: RADIUS.large * 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  ring: { position: "absolute", width: 240, height: 240, borderRadius: RADIUS.full, borderWidth: 1 },
  halo: { position: "absolute", width: 150, height: 150, borderRadius: RADIUS.full },
  disc: { width: 96, height: 96, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" },
  accent: { position: "absolute", width: 48, height: 48, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" },
  accentTop: { top: 44, left: 48 },
  accentBottom: { bottom: 44, right: 48 },
  bottom: { paddingHorizontal: PAGE_GUTTER, gap: SPACE["5"] },
  dots: { flexDirection: "row", gap: SPACE["2"], alignSelf: "center" },
  dot: { width: 8, height: 8, borderRadius: RADIUS.full },
  dotActive: { width: 24 },
  actions: { gap: SPACE["3"] },
});
