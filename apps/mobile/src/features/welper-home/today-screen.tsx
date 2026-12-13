import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { useIsFocused, useRouter, type Href } from "expo-router";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { parseDateOnly } from "@welpco/domain";
import { useQueryClient } from "@tanstack/react-query";
import {
  Badge,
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
import { jobKeys, usePendingRequests } from "@/data/jobs";
import {
  useWelperEarnings,
  useWelperJobsDone,
  useWelperProfile,
  useWelperTodayJobs,
  welperKeys,
} from "@/data/welper";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { DeclineSheet } from "@/features/jobs/decline-sheet";
import { sortRequests } from "@/features/jobs/grouping";
import { RequestCard } from "@/features/jobs/request-card";
import { RespondNoticeBanner } from "@/features/jobs/respond-notice";
import { useJobFormat } from "@/features/jobs/use-job-format";
import { useRespondToRequest } from "@/features/jobs/use-respond";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { useNow, useRefetchOnFocus } from "./hooks";
import { JobCard, JobCardSkeleton, whenLabel } from "./job-card";
import { PushPrompt } from "@/features/notifications/push-prompt";
import { useWelperSetup, WelperSetupCard } from "./setup-card";
import { dayPeriod, pickTodayCards } from "./today";

const AVAILABILITY = "/account/availability" as Href;
const PAYOUT = "/account/payout" as Href;
const EARNINGS = "/account/earnings" as Href;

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

/** The oldest pending request, ready to answer here, with a way to the rest. */
function RequestPreview({ requests, count }: { requests: BookingItem[]; count: number }) {
  const t = useTranslations("mobile.welperShell.today.requests");
  const router = useRouter();
  const queryClient = useQueryClient();
  const format = useJobFormat();
  const [declining, setDeclining] = useState<BookingItem | null>(null);
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: welperKeys.today });
    void queryClient.invalidateQueries({ queryKey: jobKeys.requests() });
  }, [queryClient]);
  const respond = useRespondToRequest({ onAccepted: refresh, onDeclined: refresh });
  const first = requests[0];
  const busyId = respond.acceptingId ?? respond.decliningId ?? null;
  const open = useCallback(
    (booking: BookingItem) => router.push({ pathname: "/jobs/[id]", params: { id: booking.id } }),
    [router],
  );
  if (!first) return null;
  return (
    <View style={styles.section}>
      <SectionHeader
        title={t("title", { count })}
        actionLabel={count > 1 ? t("seeAll") : undefined}
        onAction={count > 1 ? () => router.navigate("/requests") : undefined}
      />
      <RespondNoticeBanner notice={respond.notice} onDismiss={respond.dismissNotice} />
      <RequestCard
        booking={first}
        format={format}
        onOpen={open}
        onAccept={respond.accept}
        onDecline={setDeclining}
        accepting={respond.acceptingId === first.id}
        disabled={busyId !== null && busyId !== first.id}
      />
      <DeclineSheet
        booking={declining}
        onClose={() => setDeclining(null)}
        onDecline={respond.decline}
        busy={!!declining && respond.decliningId === declining.id}
      />
    </View>
  );
}

/** What is on its way to the bank, and when. Opens the earnings screen. */
function NextPayoutCard() {
  const t = useTranslations("mobile.welperShell.today.payout");
  const router = useRouter();
  const locale = useLocale();
  const format = useBookingFormat();
  const summary = useWelperEarnings().data?.pages[0]?.summary;
  if (!summary) return null;
  const next = summary.nextPayoutCents > 0;
  const cents = next ? summary.nextPayoutCents : summary.upcomingCents;
  if (cents <= 0) return null;
  const date = next ? parseDateOnly(summary.nextPayoutDate) : null;
  const when = date
    ? t("expected", { date: new Intl.DateTimeFormat(dateLocale(locale), { weekday: "short", month: "short", day: "numeric" }).format(date) })
    : t("onItsWay");
  const amount = format.moneyCents(cents);
  return (
    <Pressable
      onPress={() => router.push(EARNINGS)}
      accessibilityRole="button"
      accessibilityLabel={`${t("title")}: ${amount}. ${when}`}
      accessibilityHint={t("hint")}
    >
      {({ pressed }) => (
        <Card tone="tint" size="3" style={[styles.payout, pressed ? styles.pressed : null]}>
          <View style={styles.flex}>
            <View style={styles.payoutLine}>
              <Text size="2" weight="semibold" color="primary">
                {t("title")}
              </Text>
              <Heading size="6" color="primary" style={styles.tabular}>
                {amount}
              </Heading>
            </View>
            <Text size="2">
              {when}
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color="primary" />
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
  const focused = useIsFocused();
  const pending = usePendingRequests({ poll: focused });
  const requests = useMemo(() => sortRequests(pending.data?.data ?? []), [pending.data]);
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
        queryClient.invalidateQueries({ queryKey: welperKeys.earnings }),
        queryClient.invalidateQueries({ queryKey: jobKeys.requests() }),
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
        {setup.discoverable === true ? (
          <View style={styles.visible}>
            <Badge tone="success" icon="eye-outline" size="1">
              {t("visibleInSearch")}
            </Badge>
          </View>
        ) : null}
      </View>

      {jobs.isError && !jobs.data ? <Callout tone="danger">{t("loadError")}</Callout> : null}

      {cards?.current ? (
        <View style={styles.section}>
          <SectionHeader title={t("now.title")} />
          <JobCard booking={cards.current} variant="now" now={now} />
        </View>
      ) : null}

      <NextPayoutCard />

      {requests.length > 0 ? (
        <RequestPreview requests={requests} count={requests.length} />
      ) : jobs.data && jobs.data.pendingCount > 0 ? (
        <RequestsCard count={jobs.data.pendingCount} />
      ) : null}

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

      {!goLive ? <WelperSetupCard part="goLive" onReturn={refetchChecklist} /> : null}

      <PushPrompt variant="welper" />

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
  content: { gap: SPACE["4"], paddingTop: SPACE["3"] },
  titles: { gap: SPACE["1"] },
  section: { gap: SPACE["3"] },
  flex: { flex: 1, gap: 2 },
  requestRow: { flexDirection: "row", alignItems: "center", gap: SPACE["3"], minHeight: MIN_TOUCH_TARGET },
  requestIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  visible: { flexDirection: "row", marginTop: SPACE["1"] },
  payoutLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: SPACE["2"] },
  payout: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  pressed: { opacity: 0.9 },
  tabular: { fontVariant: ["tabular-nums"] },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["4"] },
  stat: { flexGrow: 1, flexBasis: 88 },
});
