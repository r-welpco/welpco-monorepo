import { Illustration } from "@/components/illustration";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useOnline } from "@/lib/use-online";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Callout, EmptyState, Heading, Screen, SegmentedControl, SPACE, Text, useTheme } from "@welpco/ui-native";
import { jobKeys, useWelperJobsInfinite } from "@/data/jobs";
import { shouldLoadMoreForSegment } from "@/features/bookings/grouping";
import { formatInstantTime } from "@/features/bookings/schedule";
import { canCheckInNow } from "@/features/jobs/check-in";
import { groupJobs, segmentCount, type JobSegment } from "@/features/jobs/grouping";
import { JobRow, JobRowSkeleton } from "@/features/jobs/job-row";
import { WelperCalendar } from "@/features/jobs/welper-calendar";
import { useJobFormat } from "@/features/jobs/use-job-format";
import { useNow } from "@/features/jobs/use-now";
import { useTranslations } from "@/i18n";

type ViewMode = JobSegment | "calendar";
export default function JobsTab() {
  const t = useTranslations("mobile.jobs.list");
  const tc = useTranslations("mobile.jobs.schedule");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const format = useJobFormat();
  const focused = useIsFocused();
  const now = useNow(30_000, focused);
  const [segment, setSegment] = useState<ViewMode>("upcoming");
  const [pulling, setPulling] = useState(false);
  const online = useOnline();

  const query = useWelperJobsInfinite();
  const queryClient = useQueryClient();
  // Native tabs stay mounted: refresh stale data whenever the tab comes back into view.
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({ queryKey: jobKeys.list(), stale: true, type: "active" });
    }, [queryClient]),
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const all = useMemo(() => query.data?.pages.flatMap((page) => page.data) ?? [], [query.data]);
  const groups = useMemo(() => groupJobs(all), [all]);
  const visible = segment === "upcoming" ? groups.upcoming : groups.past;
  const visibleCount = segment === "calendar" ? 0 : segmentCount(groups, segment);

  // Pages come newest-request first, so a segment can look short while older
  // pages still hold its jobs: keep loading a screenful.
  useEffect(() => {
    if (segment !== "calendar" && query.isSuccess && !isFetchingNextPage && shouldLoadMoreForSegment(visibleCount, !!hasNextPage)) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, query.isSuccess, segment, visibleCount]);

  const open = useCallback(
    (booking: Pick<BookingItem, "id">) => router.push({ pathname: "/jobs/[id]", params: { id: booking.id } }),
    [router],
  );

  const onRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await query.refetch();
    } finally {
      setPulling(false);
    }
  }, [query]);

  const noteFor = useCallback(
    (booking: BookingItem): string | null => {
      if (booking.status === "in_progress") {
        const time = formatInstantTime(booking.checkedInAt, format.intlLocale, booking.timezoneName);
        return time ? t("startedAt", { time }) : null;
      }
      if (booking.status === "accepted" && canCheckInNow(booking, now)) return t("checkInOpen");
      return null;
    },
    [format.intlLocale, now, t],
  );

  const header = (
    <View style={styles.header}>
      <Heading size="7" accessibilityRole="header">
        {t("title")}
      </Heading>
      <SegmentedControl<ViewMode>
        accessibilityLabel={t("segmentsLabel")}
        value={segment}
        onChange={setSegment}
        segments={[
          { value: "upcoming", label: t("upcoming") },
          { value: "calendar", label: tc("calendar") },
          { value: "past", label: t("past") },
        ]}
      />
    </View>
  );

  if (segment === "calendar") {
    return <Screen header={header}><WelperCalendar open={open} today={new Date(now)} /></Screen>;
  }

  const showPinned = segment === "upcoming" && groups.inProgress.length > 0;
  const listHeader =
    !online || showPinned ? (
      <View style={styles.pinned}>
        {!online ? <Callout tone="info">{tShell("offline")}</Callout> : null}
        {showPinned ? (
          <>
            <Text size="2" weight="semibold" color="primary" accessibilityRole="header">
              {t("inProgressHeader")}
            </Text>
            {groups.inProgress.map((booking) => (
              <JobRow key={booking.id} booking={booking} format={format} onPress={open} note={noteFor(booking)} highlight />
            ))}
            {groups.upcoming.length > 0 ? (
              <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.nextHeader}>
                {t("nextHeader")}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>
    ) : undefined;

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <View style={styles.list} accessibilityLabel={t("loadingMore")} accessibilityState={{ busy: true }}>
        {[0, 1, 2, 3].map((i) => (
          <JobRowSkeleton key={i} />
        ))}
      </View>
    );
  } else if (query.isError && all.length === 0) {
    body = (
      <EmptyState
        icon="cloud-offline-outline"
        color="danger"
        title={t("loadError")}
        message={tShell("loadError")}
        actionLabel={tShell("retry")}
        onAction={() => void query.refetch()}
      />
    );
  } else {
    body = (
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => {
          const day = format.date(item);
          const previous = index > 0 ? visible[index - 1] : undefined;
          const newDay = !previous || format.date(previous) !== day;
          return (
            <View style={newDay && index > 0 ? styles.dayGap : null}>
              {newDay && day ? (
                <Text size="2" weight="semibold" color="primary" accessibilityRole="header" style={styles.day}>
                  {day}
                </Text>
              ) : null}
              <JobRow booking={item} format={format} onPress={open} note={noteFor(item)} />
            </View>
          );
        }}
        extraData={now}
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.listContent}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.roles.primary[9]} />}
        ListEmptyComponent={
          isFetchingNextPage || hasNextPage || showPinned ? undefined : segment === "upcoming" ? (
            <EmptyState
              illustration={<Illustration name="jobs" />}
              title={t("emptyUpcomingTitle")}
              message={t("emptyUpcomingMessage")}
              actionLabel={t("seeRequests")}
              onAction={() => router.navigate("/requests")}
            />
          ) : (
            <EmptyState illustration={<Illustration name="history" />} title={t("emptyPastTitle")} message={t("emptyPastMessage")} />
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator style={styles.footer} color={colors.roles.primary[9]} accessibilityLabel={t("loadingMore")} />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      />
    );
  }

  return (
    <Screen scroll={false} header={header} contentStyle={styles.content}>
      {body}
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  header: { gap: SPACE["3"], paddingTop: SPACE["2"] },
  content: { paddingVertical: 0 },
  pinned: { gap: SPACE["3"], marginBottom: SPACE["3"] },
  nextHeader: { marginTop: SPACE["2"] },
  list: { gap: SPACE["3"], paddingTop: SPACE["3"] },
  listContent: { flexGrow: 1, paddingTop: SPACE["3"], paddingBottom: SPACE["6"] },
  separator: { height: SPACE["3"] },
  day: { marginBottom: SPACE["2"] },
  dayGap: { marginTop: SPACE["2"] },
  footer: { paddingVertical: SPACE["4"] },
});
