import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Callout,
  Card,
  EmptyState,
  Heading,
  Icon,
  LIST_ICON_INSET,
  ListItem,
  ListSection,
  MIN_TOUCH_TARGET,
  Screen,
  SectionHeader,
  SPACE,
  Stat,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useAfterSignupRedirect } from "@/auth/use-after-signup";
import {
  useWelperJobsDone,
  useWelperProfile,
  useWelperTodayJobs,
  welperKeys,
} from "@/data/welper";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { useNow, useRefetchOnFocus } from "./hooks";
import { JobCard, JobCardSkeleton, whenLabel } from "./job-card";
import { PushPrompt } from "@/features/notifications/push-prompt";
import { useWelperSetup, WelperSetupCard } from "./setup-card";
import { dayPeriod, pickTodayCards } from "./today";

const AVAILABILITY = "/account/availability" as Href;
const PAYOUT = "/account/payout" as Href;

/** "N new requests": opens the Requests tab. */
function RequestsCard({ count }: { count: number }) {
  const t = useTranslations("mobile.welperShell.today.requests");
  const router = useRouter();
  const { colors } = useTheme();
  const title = t("title", { count });
  return (
    <Pressable
      onPress={() => router.navigate("/requests")}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${t("message")}`}
      accessibilityHint={t("hint")}
    >
      {({ pressed }) => (
        <Card
          style={[
            { borderColor: colors.roles.warning[7], backgroundColor: colors.roles.warning[2] },
            pressed ? { backgroundColor: colors.roles.warning[3] } : null,
          ]}
        >
          <View style={styles.requestRow}>
            <View style={[styles.requestIcon, { backgroundColor: colors.roles.warning[4] }]}>
              <Icon name="file-tray-full-outline" size={20} color={colors.roles.warning[11]} />
            </View>
            <View style={styles.flex}>
              <Text weight="medium">{title}</Text>
              <Text size="2" color="muted">
                {t("message")}
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={colors.roles.neutral[8]} />
          </View>
        </Card>
      )}
    </Pressable>
  );
}

function useStats() {
  const tHome = useTranslations("dashboard.home");
  const t = useTranslations("mobile.welperShell.today.stats");
  const locale = useLocale();
  const profile = useWelperProfile();
  const jobsDone = useWelperJobsDone();
  const intlLocale = dateLocale(locale);
  const data = profile.data;
  const stats: { key: string; label: string; value: string; hint?: string }[] = [];
  stats.push({
    key: "done",
    label: tHome("stats.completedJobs"),
    value: jobsDone.data === undefined ? "–" : new Intl.NumberFormat(intlLocale).format(jobsDone.data),
  });
  const reviews = data?.reviewCount ?? 0;
  stats.push(
    reviews > 0 && typeof data?.averageRating === "number"
      ? {
          key: "rating",
          label: tHome("stats.rating"),
          value: new Intl.NumberFormat(intlLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
            data.averageRating,
          ),
          hint: t("reviewCount", { count: reviews }),
        }
      : { key: "rating", label: tHome("stats.rating"), value: "–", hint: t("noReviews") },
  );
  const minutes = data?.responseTimeMinutes;
  if (typeof minutes === "number" && minutes >= 0) {
    stats.push({
      key: "response",
      label: tHome("stats.responseTime"),
      value:
        minutes < 60
          ? tHome("statsResponseMinutes", { minutes: Math.max(1, Math.round(minutes)) })
          : tHome("statsResponseHours", { hours: Math.round(minutes / 60) }),
    });
  }
  return { stats, title: tHome("statsSectionTitle") };
}

/**
 * Today (docs/mobile-phase-3-plan.md, W-D1): what needs the Welper now. The
 * job under way, new requests, the go-live checklist while setting up, the
 * next job with its countdown and check-in window, numbers and shortcuts.
 */
export function TodayScreen() {
  useAfterSignupRedirect();
  const t = useTranslations("mobile.welperShell.today");
  const tShell = useTranslations("mobile.welperShell");
  const locale = useLocale();
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const format = useBookingFormat();
  const profile = useWelperProfile();
  const jobs = useWelperTodayJobs();
  const setup = useWelperSetup();
  const { stats, title: statsTitle } = useStats();
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = useCallback(
    () =>
      Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: welperKeys.today }),
        queryClient.invalidateQueries({ queryKey: welperKeys.checklist }),
        queryClient.invalidateQueries({ queryKey: welperKeys.profile }),
        queryClient.invalidateQueries({ queryKey: welperKeys.stats }),
      ]),
    [queryClient],
  );
  const refetchChecklist = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: welperKeys.checklist });
    void queryClient.invalidateQueries({ queryKey: welperKeys.profile });
  }, [queryClient]);
  useRefetchOnFocus(useCallback(() => void refreshAll(), [refreshAll]));

  async function onRefresh() {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  }

  const cards = useMemo(() => (jobs.data ? pickTodayCards(jobs.data, new Date(now)) : null), [jobs.data, now]);

  const date = new Date(now);
  const firstName = profile.data?.firstName?.trim().split(/\s+/)[0];
  const period = dayPeriod(date.getHours());
  const greeting = firstName ? t(`greeting.${period}`, { name: firstName }) : t(`greetingNoName.${period}`);
  const today = new Intl.DateTimeFormat(dateLocale(locale), { weekday: "long", month: "long", day: "numeric" }).format(date);
  const goLive = setup.groups ? setup.groups.sectionAComplete : true;

  return (
    <Screen
      edges={["top", "left", "right"]}
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.roles.primary[9]}
          colors={[colors.roles.primary[9]]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      <View style={styles.titles}>
        <Text size="2" weight="medium" color="muted">
          {today.charAt(0).toLocaleUpperCase(locale) + today.slice(1)}
        </Text>
        <Heading size="7" accessibilityRole="header">
          {greeting}
        </Heading>
      </View>

      {jobs.isError && !jobs.data ? <Callout tone="danger">{t("loadError")}</Callout> : null}

      {cards?.current ? (
        <View style={styles.section}>
          <SectionHeader title={t("now.title")} />
          <JobCard booking={cards.current} variant="now" now={now} />
        </View>
      ) : null}

      {jobs.data && jobs.data.pendingCount > 0 ? <RequestsCard count={jobs.data.pendingCount} /> : null}

      {!goLive ? <WelperSetupCard part="goLive" onReturn={refetchChecklist} /> : null}

      <PushPrompt variant="welper" />

      {jobs.isPending ? (
        <View style={styles.section} accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
          <JobCardSkeleton />
        </View>
      ) : cards?.next ? (
        <View style={styles.section}>
          <SectionHeader
            title={t("next.title")}
            actionLabel={t("next.allJobs")}
            onAction={() => router.navigate("/jobs")}
          />
          <JobCard booking={cards.next} variant="next" now={now} />
          {cards.later.length > 0 ? (
            <ListSection header={t("next.later")}>
              {cards.later.map((booking) => (
                <ListItem
                  key={booking.id}
                  icon="calendar-outline"
                  title={booking.customerFirstName?.trim() || t("customerFallback")}
                  subtitle={[format.serviceName(booking), whenLabel(booking, format.intlLocale, t, now)]
                    .filter(Boolean)
                    .join(" · ")}
                  onPress={() => router.push({ pathname: "/jobs/[id]", params: { id: booking.id } })}
                  accessibilityHint={t("openJobHint")}
                />
              ))}
            </ListSection>
          ) : null}
        </View>
      ) : jobs.data && !cards?.current ? (
        <EmptyState
          compact
          icon="sunny-outline"
          title={t("empty.title")}
          message={setup.discoverable === false ? t("empty.notDiscoverable") : t("empty.discoverable")}
        />
      ) : null}

      {goLive ? <WelperSetupCard part="recommended" onReturn={refetchChecklist} /> : null}

      <View style={styles.section}>
        <SectionHeader title={statsTitle} />
        <Card style={styles.stats}>
          {stats.map((stat) => (
            <Stat key={stat.key} label={stat.label} value={stat.value} hint={stat.hint} style={styles.stat} />
          ))}
        </Card>
      </View>

      <ListSection header={t("manage.title")} separatorInset={LIST_ICON_INSET}>
        <ListItem
          icon="calendar-outline"
          title={tShell("account.availability")}
          subtitle={t("manage.availabilitySubtitle")}
          onPress={() => router.push(AVAILABILITY)}
        />
        <ListItem
          icon="wallet-outline"
          title={tShell("account.payouts")}
          subtitle={t("manage.payoutsSubtitle")}
          onPress={() => router.push(PAYOUT)}
        />
      </ListSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACE["6"] },
  titles: { gap: SPACE["1"], paddingTop: SPACE["4"] },
  section: { gap: SPACE["3"] },
  flex: { flex: 1, gap: 2 },
  requestRow: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], minHeight: MIN_TOUCH_TARGET },
  requestIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["4"] },
  stat: { flexGrow: 1, flexBasis: 88 },
});
