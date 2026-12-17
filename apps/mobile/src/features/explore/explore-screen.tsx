import { useEffect, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Card,
  Heading,
  SPACE,
  Screen,
  SearchFieldButton,
  SectionHeader,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useAfterSignupRedirect } from "@/auth/use-after-signup";
import { useNextUpcomingBooking } from "@/data/discovery";
import { queryKeys } from "@/data/keys";
import { useCustomerProfile } from "@/data/profile";
import { NotificationBell } from "@/features/notifications/bell";
import { useTranslations } from "@/i18n";
import { CategoryGrid } from "./category-grid";
import { LocationSheet } from "./location-sheet";
import { normalizePostalCode, seedSearchLocation } from "./location-store";
import { NearbyWelpers } from "./nearby-welpers";
import { NextBookingCard } from "./next-booking-card";
import { SetupProgress } from "./setup-progress";
import { BrowseTopBar } from "./top-bar";

export type DayPeriod = "morning" | "afternoon" | "evening";

export function dayPeriod(hour: number): DayPeriod {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

/**
 * Explore tab: the customer's search-first home (docs/mobile-phase-2-plan.md,
 * D11). Greeting, search, location, next booking, setup progress, categories.
 */
export function ExploreScreen() {
  useAfterSignupRedirect();
  const t = useTranslations("mobile.explore");
    const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const profile = useCustomerProfile();
  const nextBooking = useNextUpcomingBooking();
  const [locationOpen, setLocationOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Default the search area to the customer's home postal code (once per session).
  const homePostal = normalizePostalCode(profile.data?.address?.zipPostalCode);
  useEffect(() => {
    if (homePostal) seedSearchLocation({ source: "postal", postalCode: homePostal, fromHome: true });
  }, [homePostal]);

  const firstName = profile.data?.firstName?.trim().split(/\s+/)[0];
  const period = dayPeriod(new Date().getHours());
  const greeting = firstName ? t(`greeting.${period}`, { name: firstName }) : t(`greetingNoName.${period}`);

  async function refresh() {
    setRefreshing(true);
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: queryKeys.customerProfile }),
      queryClient.invalidateQueries({ queryKey: queryKeys.setupChecklist }),
      queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot }),
      queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
      queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount }),
    ]);
    setRefreshing(false);
  }

  return (
    <Screen
      edges={["top", "left", "right"]}
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={colors.roles.primary[9]}
          colors={[colors.roles.primary[9]]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      <BrowseTopBar onLocationPress={() => setLocationOpen(true)} trailing={<NotificationBell />} />

      {nextBooking.data ? (
        <View style={styles.section}>
          <SectionHeader
            title={t(nextBooking.data.status === "in_progress" ? "nextBooking.live" : "nextBooking.title")}
            actionLabel={t("nextBooking.seeAll")}
            onAction={() => router.push("/bookings")}
          />
          <NextBookingCard booking={nextBooking.data} />
        </View>
      ) : null}

      <Card tone={nextBooking.data ? "accent" : "brand"} style={styles.hero}>
        <View style={styles.titles}>
          <Text size="2" weight="medium" color={nextBooking.data ? "onAccent" : "onBrandMuted"}>
            {greeting}
          </Text>
          <Heading size="7" color={nextBooking.data ? "onAccent" : "onBrand"}>{t("headline")}</Heading>
        </View>
        <SearchFieldButton
          size="4"
          placeholder={t("searchPlaceholder")}
          accessibilityHint={t("searchHint")}
          onPress={() => router.push("/search")}
        />
      </Card>

      <SetupProgress />

      <View style={styles.section}>
        <SectionHeader title={t("categoriesTitle")} />
        <CategoryGrid />
      </View>

      <NearbyWelpers onChangeArea={() => setLocationOpen(true)} />

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACE["4"], paddingTop: SPACE["3"], paddingBottom: SPACE["8"] },
  hero: { gap: SPACE["3"] },
  titles: { gap: SPACE["1"] },
  section: { gap: SPACE["3"] },
});
