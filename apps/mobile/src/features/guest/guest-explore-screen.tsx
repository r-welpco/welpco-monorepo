import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Banner, Button, Heading, Screen, SearchFieldButton, SectionHeader, SPACE } from "@welpco/ui-native";
import { CategoryGrid } from "@/features/explore/category-grid";
import { LocationLine } from "@/features/explore/explore-screen";
import { LocationSheet } from "@/features/explore/location-sheet";
import { useTranslations } from "@/i18n";
import { useBrowsePaths } from "./browse-scope";

const LOGO = require("../../../assets/welpco-mark.png") as number;

/** Explore without an account: search, location and categories, with a way to sign in. */
export function GuestExploreScreen() {
  const t = useTranslations("mobile.onboarding.guest");
  const te = useTranslations("mobile.explore");
  const router = useRouter();
  const paths = useBrowsePaths();
  const [locationOpen, setLocationOpen] = useState(false);

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.topBar}>
        <Image source={LOGO} style={styles.logo} contentFit="contain" accessibilityLabel="Welpco" />
        <Button size="2" onPress={() => router.push("/login")}>
          {t("signIn")}
        </Button>
      </View>

      <View style={styles.hero}>
        <Heading size="7">{t("title")}</Heading>
        <SearchFieldButton
          size="4"
          placeholder={te("searchPlaceholder")}
          accessibilityHint={te("searchHint")}
          onPress={() => router.push(paths.search())}
        />
        <LocationLine onPress={() => setLocationOpen(true)} />
      </View>

      <Banner
        tone="info"
        icon="person-circle-outline"
        title={t("bannerTitle")}
        message={t("bannerMessage")}
        actionLabel={t("bannerAction")}
        onAction={() => router.push("/sign-up")}
      />

      <View style={styles.section}>
        <SectionHeader title={te("categoriesTitle")} />
        <CategoryGrid />
      </View>

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACE["5"], paddingBottom: SPACE["8"] },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  logo: { width: 40, height: 40 },
  hero: { gap: SPACE["4"] },
  section: { gap: SPACE["3"] },
});
