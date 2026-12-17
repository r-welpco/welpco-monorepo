import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Card, Heading, Screen, SearchFieldButton, SectionHeader, SPACE, Text } from "@welpco/ui-native";
import { CategoryGrid } from "@/features/explore/category-grid";
import { LocationSheet } from "@/features/explore/location-sheet";
import { NearbyWelpers } from "@/features/explore/nearby-welpers";
import { BrowseTopBar } from "@/features/explore/top-bar";
import { useTranslations } from "@/i18n";
import { useBrowsePaths } from "./browse-scope";

/** Explore without an account: search, categories and nearby Welpers, with a way to sign in. */
export function GuestExploreScreen() {
  const t = useTranslations("mobile.onboarding.guest");
  const te = useTranslations("mobile.explore");
  const router = useRouter();
  const paths = useBrowsePaths();
  const [locationOpen, setLocationOpen] = useState(false);

  return (
    <Screen contentStyle={styles.content}>
      <BrowseTopBar
        onLocationPress={() => setLocationOpen(true)}
        trailing={
          <Button size="2" onPress={() => router.push("/login")}>
            {t("signIn")}
          </Button>
        }
      />

      <View style={styles.hero}>
        <Heading size="7">{te("headline")}</Heading>
        <SearchFieldButton
          size="4"
          placeholder={te("searchPlaceholder")}
          accessibilityHint={te("searchHint")}
          onPress={() => router.push(paths.search())}
        />
      </View>

      <View style={styles.section}>
        <SectionHeader title={te("categoriesTitle")} />
        <CategoryGrid />
      </View>

      <NearbyWelpers onChangeArea={() => setLocationOpen(true)} />

      <Card tone="accent" style={styles.guest}>
        <View style={styles.guestCopy}>
          <Text weight="semibold" color="onAccent">
            {t("bannerTitle")}
          </Text>
          <Text size="2" color="muted">
            {t("bannerMessage")}
          </Text>
        </View>
        <Button size="2" variant="outline" onPress={() => router.push("/sign-up")}>
          {t("bannerAction")}
        </Button>
      </Card>

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACE["5"], paddingTop: SPACE["3"], paddingBottom: SPACE["8"] },
  hero: { gap: SPACE["4"] },
  section: { gap: SPACE["3"] },
  guest: { gap: SPACE["3"] },
  guestCopy: { flex: 1, gap: 2 },
});
