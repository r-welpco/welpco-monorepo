import { useEffect, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Heading,
  Icon,
  MIN_TOUCH_TARGET,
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
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { CategoryGrid } from "./category-grid";
import { LocationSheet } from "./location-sheet";
import { normalizePostalCode, searchLocationLabel, seedSearchLocation, useSearchLocation } from "./location-store";
import { NextBookingCard } from "./next-booking-card";
import { SetupProgress } from "./setup-progress";

export type DayPeriod = "morning" | "afternoon" | "evening";

export function dayPeriod(hour: number): DayPeriod {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

/** "Near H2X 1Y4 · Change": shows and changes the shared search location. */
export function LocationLine({ onPress }: { onPress: () => void }) {
  const t = useTranslations("mobile.explore.location");
  const location = useSearchLocation();
  const label = searchLocationLabel(location);
  const text = !location ? t("notSet") : label ? t("near", { place: label }) : t("nearYou");
  const action = location ? t("change") : t("set");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${text}. ${action}`}
      accessibilityHint={t("changeHint")}
      hitSlop={4}
      style={({ pressed }) => [styles.locationLine, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon name={location?.source === "device" ? "navigate" : "location"} size={16} color="primary" />
      <Text size="2" color="muted" numberOfLines={1} style={styles.shrink}>
        {text}
      </Text>
      <Text size="2" color="muted" aria-hidden>
        ·
      </Text>
      <Text size="2" weight="medium" color="primary">
        {action}
      </Text>
    </Pressable>
  );
}

/**
 * Explore tab: the customer's search-first home (docs/mobile-phase-2-plan.md,
 * D11). Greeting, search, location, next booking, setup progress, categories.
 */
export function ExploreScreen() {
  useAfterSignupRedirect();
  const t = useTranslations("mobile.explore");
  const locale = useLocale();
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

  const now = new Date();
  const firstName = profile.data?.firstName?.trim().split(/\s+/)[0];
  const period = dayPeriod(now.getHours());
  const greeting = firstName ? t(`greeting.${period}`, { name: firstName }) : t(`greetingNoName.${period}`);
  const today = new Intl.DateTimeFormat(dateLocale(locale), { weekday: "long", month: "long", day: "numeric" }).format(now);

  async function refresh() {
    setRefreshing(true);
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: queryKeys.customerProfile }),
      queryClient.invalidateQueries({ queryKey: queryKeys.setupChecklist }),
      queryClient.invalidateQueries({ queryKey: queryKeys.bookingsRoot }),
      queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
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
      <View style={styles.hero}>
        <View style={styles.titles}>
          <Text size="2" weight="medium" color="muted">
            {today.charAt(0).toLocaleUpperCase(locale) + today.slice(1)}
          </Text>
          <Heading size="7">{greeting}</Heading>
        </View>
        <SearchFieldButton
          size="4"
          placeholder={t("searchPlaceholder")}
          accessibilityHint={t("searchHint")}
          onPress={() => router.push("/search")}
        />
        <LocationLine onPress={() => setLocationOpen(true)} />
      </View>

      {nextBooking.data ? (
        <View style={styles.section}>
          <SectionHeader
            title={t("nextBooking.title")}
            actionLabel={t("nextBooking.seeAll")}
            onAction={() => router.push("/bookings")}
          />
          <NextBookingCard booking={nextBooking.data} />
        </View>
      ) : null}

      <SetupProgress />

      <View style={styles.section}>
        <SectionHeader title={t("categoriesTitle")} />
        <CategoryGrid />
      </View>

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACE["6"], paddingBottom: SPACE["8"] },
  hero: { gap: SPACE["4"] },
  titles: { gap: SPACE["1"] },
  section: { gap: SPACE["3"] },
  locationLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["1"] + 2,
    minHeight: MIN_TOUCH_TARGET,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  shrink: { flexShrink: 1 },
});
