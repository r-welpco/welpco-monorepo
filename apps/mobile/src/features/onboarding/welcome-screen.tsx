import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { BottomBar, Button, CARD_SHADOW, Heading, RADIUS, Screen, SPACE, Text, useReducedMotion, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { markOnboardingSeen } from "./onboarding-store";

const COMMUNITY = require("../../../assets/community.png") as number;
const LOGO = require("../../../assets/welpco-mark.png") as number;

/** First screen on a new install: start the tour, sign in, or sign up as a Welper. */
export function WelcomeScreen() {
  const t = useTranslations("mobile.onboarding.welcome");
  const router = useRouter();
  // The mark is forest green: tint it on a dark background so it stays visible.
  const { scheme, colors } = useTheme();
  const reduced = useReducedMotion();

  // Anyone leaving for sign-in or sign-up has seen enough: don't show the tour again.
  const leaveFor = (path: "/login" | "/sign-up") => {
    markOnboardingSeen();
    router.push(path);
  };

  return (
    <Screen
      contentStyle={styles.content}
      footer={
        <BottomBar>
          <Button onPress={() => router.push("/tour")}>{t("getStarted")}</Button>
          <Button variant="outline" onPress={() => leaveFor("/login")}>
            {t("haveAccount")}
          </Button>
          <Button variant="ghost" size="2" onPress={() => leaveFor("/sign-up")}>
            {t("becomeWelper")}
          </Button>
        </BottomBar>
      }
    >
      <View style={styles.art}>
        <Image source={COMMUNITY} style={styles.photo} transition={reduced ? 0 : 180} contentFit="cover" accessible={false} />
        <View style={[styles.seal, { backgroundColor: colors.surface, borderColor: colors.background }]}>
          <Image
            source={LOGO}
            style={styles.logo}
            contentFit="contain"
            tintColor={scheme === "dark" ? colors.text : undefined}
            accessibilityLabel="Welpco"
          />
        </View>
      </View>
      <View style={styles.copy}>
        <Heading size="7">{t("title")}</Heading>
        <Text size="4" color="muted">
          {t("body")}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { justifyContent: "center", gap: SPACE["4"] },
  art: { paddingBottom: SPACE["6"] },
  seal: {
    position: "absolute", bottom: 0, left: SPACE["4"],
    width: 68, height: 68, alignItems: "center", justifyContent: "center",
    borderRadius: RADIUS.full, borderWidth: 4, boxShadow: CARD_SHADOW,
  },
  photo: { width: "100%", aspectRatio: 1.35, maxHeight: 320, borderRadius: RADIUS.xlarge },
  logo: { width: 40, height: 40 },
  copy: { gap: SPACE["2"], paddingHorizontal: SPACE["1"] },
});
