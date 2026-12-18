import { Illustration } from "@/components/illustration";
import { useNow } from "@/features/jobs/use-now";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useOnline } from "@/lib/use-online";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { openVisitSections, bookingWindowEnded, serviceTodayIso, todayLocalIso } from "@welpco/domain";
import {
  Banner,
  Callout,
  EmptyState,
  Heading,
  Screen,
  SegmentedControl,
  SPACE,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useBookingsInfinite } from "@/data/bookings";
import { BookingRow, BookingRowSkeleton } from "@/features/bookings/booking-row";
import {
  bookingCountdown,
  groupBookings,
  shouldLoadMoreForSegment,
  upcomingRows,
  type BookingSegment,
  type UpcomingRow,
} from "@/features/bookings/grouping";
import { needsHoldApproval } from "@/features/bookings/status";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";

/** Bookings tab: Upcoming / Past, with anything that needs the customer pinned on top (D11). */
export default function BookingsTab() {
  const t = useTranslations("mobile.bookings.list");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const format = useBookingFormat();
  const [segment, setSegment] = useState<BookingSegment>("upcoming");
  const [pulling, setPulling] = useState(false);
  const online = useOnline();

  const query = useBookingsInfinite();
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const all = useMemo(() => query.data?.pages.flatMap((page) => page.data) ?? [], [query.data]);
  const groups = useMemo(() => groupBookings(all), [all]);
  const visible = segment === "upcoming" ? groups.upcoming : groups.past;
  const now = useNow(30_000);
  const today = todayLocalIso(new Date(now));
  const rows = useMemo<UpcomingRow<BookingItem>[]>(
    () => {
      if (segment === "past") return groups.past.map((booking) => ({ type: "booking", booking }));
      const { live, scheduled, earlier } = openVisitSections(groups.upcoming, now);
      const result: UpcomingRow<BookingItem>[] = [];
      if (live.length) {
        result.push({ type: "header", id: "live" });
        for (const booking of live) result.push({ type: "booking", booking });
      }
      const upcoming = upcomingRows(scheduled, today);
      if (upcoming[0]?.type === "booking") result.push({ type: "header", id: "next" });
      result.push(...upcoming);
      if (earlier.length) {
        result.push({ type: "header", id: "elapsed" });
        for (const booking of earlier) result.push({ type: "booking", booking });
      }
      return result;
    },
    [groups, segment, today, now],
  );
  const countdownLabel = (booking: BookingItem) => {
    const countdown = segment === "upcoming" && booking.status !== "in_progress" && !bookingWindowEnded(booking, now) ? bookingCountdown(booking.scheduledDate, serviceTodayIso(booking.timezoneName, now)) : null;
    if (!countdown) return null;
    return countdown.kind === "days" ? t("inDays", { count: countdown.days }) : t(countdown.kind);
  };

  // Open visits come first, so history can start several pages in.
  useEffect(() => {
    if (query.isSuccess && !isFetchingNextPage && shouldLoadMoreForSegment(visible.length, !!hasNextPage)) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, query.isSuccess, visible.length]);

  const open = useCallback(
    (booking: Pick<BookingItem, "id">) => router.push({ pathname: "/bookings/[id]", params: { id: booking.id } }),
    [router],
  );

  const message = useCallback(
    (booking: Pick<BookingItem, "id">) => router.push({ pathname: "/chat/[bookingId]", params: { bookingId: booking.id } }),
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

  const findWelper = useCallback(() => router.navigate("/explore"), [router]);

  const header = (
    <View style={styles.header}>
      <Heading size="7" accessibilityRole="header">
        {t("title")}
      </Heading>
      <SegmentedControl<BookingSegment>
        accessibilityLabel={t("segmentsLabel")}
        value={segment}
        onChange={setSegment}
        segments={[
          { value: "upcoming", label: t("upcoming") },
          { value: "past", label: t("past") },
        ]}
      />
    </View>
  );

  const listHeader =
    !online || groups.actionNeeded.length > 0 ? (
      <View style={styles.pinned}>
        {!online ? <Callout tone="info">{tShell("offline")}</Callout> : null}
        {groups.actionNeeded.length > 0 ? (
          <Text size="2" weight="medium" color="muted" accessibilityRole="header">
            {t("actionNeededHeader")}
          </Text>
        ) : null}
        {groups.actionNeeded.map((booking) => (
          <Banner
            key={booking.id}
            tone="warning"
            icon="card-outline"
            title={needsHoldApproval(booking) ? t("actionHold") : t("actionExtra")}
            message={t("actionMessage", { service: format.serviceName(booking), date: format.date(booking) })}
            onPress={() => open(booking)}
          />
        ))}
      </View>
    ) : undefined;

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <View style={styles.list} accessibilityLabel={t("loadingMore")} accessibilityState={{ busy: true }}>
        {[0, 1, 2, 3].map((i) => (
          <BookingRowSkeleton key={i} />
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
        data={rows}
        keyExtractor={(item) => (item.type === "header" ? `header-${item.id}` : item.booking.id)}
        renderItem={({ item }) =>
          item.type === "header" ? (
            <Text size="2" weight="medium" color="muted" accessibilityRole="header">
              {t(`${item.id}Header` as const)}
            </Text>
          ) : (
            <BookingRow
              booking={item.booking}
              now={now}
              format={format}
              onPress={open}
              countdown={countdownLabel(item.booking)}
              onMessage={segment === "upcoming" ? message : undefined}
            />
          )
        }
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.listContent}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.roles.primary[9]} />
        }
        ListEmptyComponent={
          isFetchingNextPage || hasNextPage ? undefined : segment === "upcoming" ? (
            <EmptyState
              illustration={<Illustration name="bookings" />}
              title={t("emptyUpcomingTitle")}
              message={t("emptyUpcomingMessage")}
              actionLabel={t("findWelper")}
              onAction={findWelper}
            />
          ) : (
            <EmptyState
              illustration={<Illustration name="history" />}
              title={t("emptyPastTitle")}
              message={t("emptyPastMessage")}
              actionLabel={t("findWelper")}
              onAction={findWelper}
            />
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator
              style={styles.footer}
              color={colors.roles.primary[9]}
              accessibilityLabel={t("loadingMore")}
            />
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
  pinned: { gap: SPACE["3"], marginBottom: SPACE["4"] },
  list: { gap: SPACE["3"], paddingTop: SPACE["3"] },
  listContent: { flexGrow: 1, paddingTop: SPACE["3"], paddingBottom: SPACE["6"] },
  separator: { height: SPACE["3"] },
  footer: { paddingVertical: SPACE["4"] },
});
