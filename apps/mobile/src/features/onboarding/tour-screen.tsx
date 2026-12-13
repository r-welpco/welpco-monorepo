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
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Avatar, Badge, Button, CARD_SHADOW, Card, Divider, Heading, Icon, PAGE_GUTTER, RADIUS, SPACE, Text, useReducedMotion, useTheme, type IconName } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { markOnboardingSeen } from "./onboarding-store";
import { isLastStep, pageForOffset, TOUR_ART, TOUR_STEPS, type TourStep } from "./tour";

/** Sample Welper card for "Choose with confidence": badge, rating and a review. */
function TrustArt() {
  const t = useTranslations("mobile.onboarding.tour.sample");
  const { colors } = useTheme();
  return (
    <Card style={styles.sample}>
      <View style={styles.sampleRow}>
        <Avatar name={t("name")} size="4" decorative />
        <View style={styles.sampleText}>
          <Text weight="semibold">{t("name")}</Text>
          <Text size="2" color="muted">
            {t("service")}
          </Text>
        </View>
        <Badge tone="success" icon="shield-checkmark" size="1">
          {t("verified")}
        </Badge>
      </View>
      <View style={styles.sampleLine}>
        <Icon name="star" size={16} color={colors.roles.warning[9]} />
        <Text size="2" weight="medium">
          {t("reviews")}
        </Text>
      </View>
      <Divider />
      <Text size="2" color="muted">
        {t("quote")}
      </Text>
    </Card>
  );
}

/** Sample request for "Book in a few taps": time, price, chat, then sent. */
function BookArt() {
  const t = useTranslations("mobile.onboarding.tour.sample");
  const { colors } = useTheme();
  const lines: [IconName, string][] = [
    ["calendar-outline", t("when")],
    ["pricetag-outline", t("price")],
    ["chatbubble-outline", t("chat")],
  ];
  return (
    <Card style={styles.sample}>
      {lines.map(([icon, label]) => (
        <View key={icon} style={styles.sampleLine}>
          <Icon name={icon} size={18} color={colors.roles.primary[11]} />
          <Text size="2" style={styles.sampleText}>
            {label}
          </Text>
        </View>
      ))}
      <Divider />
      <Badge tone="success" icon="checkmark-circle">
        {t("sent")}
      </Badge>
    </Card>
  );
}

function TourArt({ step }: { step: TourStep }) {
  const { colors } = useTheme();
  const primary = colors.roles.primary;
  const art = TOUR_ART[step];
  if (step === "find") {
    return (
      <View style={[styles.art, { backgroundColor: primary[3] }]}>
        <Image source={require("../../../assets/art/neighbourhood.png")} style={styles.scene}
          contentFit="contain" accessible={false} />
      </View>
    );
  }
  if (step === "trust" || step === "book") {
    return (
      <View
        style={[styles.art, styles.artPadded, { backgroundColor: primary[3] }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {step === "trust" ? <TrustArt /> : <BookArt />}
      </View>
    );
  }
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
  const reducedMotion = useReducedMotion();
  const scroller = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const last = isLastStep(index);

  const finish = (path: "/guest" | "/login") => {
    markOnboardingSeen();
    if (path === "/guest") router.replace("/guest");
    else router.push("/login");
  };

  const goTo = (next: number) => {
    scroller.current?.scrollTo({ x: next * width, animated: !reducedMotion });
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
          <ScrollView key={step} style={{ width }} contentContainerStyle={styles.page}>
            <TourArt step={step} />
            <View style={styles.copy}>
              <Heading size="7">{t(`steps.${step}.title`)}</Heading>
              <Text size="4" color="muted">
                {t(`steps.${step}.body`)}
              </Text>
            </View>
          </ScrollView>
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
  page: { paddingHorizontal: PAGE_GUTTER, paddingVertical: SPACE["4"], gap: SPACE["5"] },
  copy: { gap: SPACE["3"] },
  art: { minHeight: 280, borderRadius: RADIUS.xlarge, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  scene: { width: "94%", height: 242 },
  artPadded: { paddingHorizontal: SPACE["5"], alignItems: "stretch" },
  sample: { gap: SPACE["3"] },
  sampleRow: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  sampleLine: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  sampleText: { flex: 1 },
  ring: { position: "absolute", width: 240, height: 240, borderRadius: RADIUS.full, borderWidth: 1 },
  halo: { position: "absolute", width: 150, height: 150, borderRadius: RADIUS.full },
  disc: { width: 96, height: 96, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" },
  accent: { boxShadow: CARD_SHADOW, position: "absolute", width: 48, height: 48, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" },
  accentTop: { top: 40, left: "14%" },
  accentBottom: { bottom: 40, right: "14%" },
  bottom: { paddingHorizontal: PAGE_GUTTER, gap: SPACE["5"] },
  dots: { flexDirection: "row", gap: SPACE["2"], alignSelf: "center" },
  dot: { width: 8, height: 8, borderRadius: RADIUS.full },
  dotActive: { width: 28 },
  actions: { gap: SPACE["3"] },
});
