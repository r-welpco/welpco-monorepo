import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { BottomBar, Button, Heading, RADIUS, Screen, SPACE, Text, useTheme } from "@welpco/ui-native";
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
      <Image source={COMMUNITY} style={styles.photo} contentFit="cover" accessible={false} />
      <Image source={LOGO} style={styles.logo} contentFit="contain" tintColor={scheme === "dark" ? colors.text : undefined} accessibilityLabel="Welpco" />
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
  photo: { width: "100%", aspectRatio: 1.55, maxHeight: 320, borderRadius: RADIUS.xlarge },
  logo: { width: 48, height: 48 },
  copy: { gap: SPACE["3"] },
});
