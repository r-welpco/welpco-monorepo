import { Illustration } from "@/components/illustration";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { notificationTarget } from "@welpco/domain";
import { indexChatBookings } from "@welpco/api-client/services/communication-service";
import type { NotificationItem } from "@welpco/api-client/services/notification-service";
import {
  Button,
  Divider,
  EmptyState,
  Heading,
  IconButton,
  LIST_ICON_INSET,
  ListItem,
  PAGE_GUTTER,
  Screen,
  SkeletonListItem,
  SPACE,
  Text,
  TextLink,
  useTheme,
} from "@welpco/ui-native";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from "@/data/notifications";
import { useChatInbox } from "@/data/chat";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { formatClock } from "@/features/bookings/schedule";
import { bookingDay, inboxTime } from "@/features/chat/inbox-screen";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { encodeTarget } from "@/links/targets";
import { notificationIcon } from "./category-icons";

/** Notifications list, opened from the bell: newest first, unread marked with a dot. */
export function NotificationsInboxScreen() {
  const t = useTranslations("mobile.notifications.inbox");
  const tc = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const locale = useLocale();
  const intlLocale = useMemo(() => dateLocale(locale), [locale]);
  const list = useNotifications();
  const format = useBookingFormat();
  const { items: conversations } = useChatInbox();
  const visits = useMemo(() => indexChatBookings(conversations), [conversations]);
  const sentAt = useMemo(() => new Intl.DateTimeFormat(intlLocale, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }), [intlLocale]);
  const unread = useUnreadNotificationCount();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const [pulling, setPulling] = useState(false);

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (list.data?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
  }, [list.data]);

  const refresh = useCallback(async () => {
    setPulling(true);
    try {
      await list.refetch();
    } finally {
      setPulling(false);
    }
  }, [list]);

  const open = (item: NotificationItem) => {
    if (!item.isRead) markRead.mutate(item.id);
    if (item.metadata?.kind === "support_reply" && typeof item.metadata.ticketId === "string") {
      router.push({ pathname: "/account/support", params: { ticket: item.metadata.ticketId } });
      return;
    }
    const target = notificationTarget({ ...item.metadata, category: item.category });
    if (target.kind === "home") return;
    router.push({ pathname: "/open", params: { target: encodeTarget(target) } });
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.topBar}>
        <IconButton icon="chevron-back" variant="surface" accessibilityLabel={tc("back")} onPress={() => router.back()} />
        <IconButton
          icon="settings-outline"
          variant="surface"
          accessibilityLabel={t("settings")}
          onPress={() => router.push("/account/notifications")}
        />
      </View>
      <View style={styles.titleRow}>
        <Heading size="7" accessibilityRole="header" style={styles.flex}>
          {t("title")}
        </Heading>
        {unread > 0 || items.some((item) => !item.isRead) ? (
          <Text size="2">
            <TextLink onPress={() => markAll.mutate()}>{t("markAllRead")}</TextLink>
          </Text>
        ) : null}
      </View>
    </View>
  );

  return (
    <Screen scroll={false} header={header} contentStyle={styles.body} edges={["top", "left", "right"]}>
      {list.isPending ? (
        <View style={styles.list} accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonListItem key={i} />
          ))}
        </View>
      ) : list.isError && items.length === 0 ? (
        <EmptyState
          icon="cloud-offline-outline"
          color="danger"
          title={tc("loadError")}
          actionLabel={tc("retry")}
          onAction={() => void list.refetch()}
          style={styles.list}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <Divider inset={LIST_ICON_INSET} />}
          renderItem={({ item }) => {
            const chat = typeof item.metadata?.bookingId === "string" ? visits.get(item.metadata.bookingId) : undefined;
            const when = inboxTime(item.createdAt, intlLocale);
            const sent = Date.parse(item.createdAt);
            const context = chat ? [
              chat.otherPartyDisplayName || chat.otherPartyFirstName,
              bookingDay(chat.scheduledDate, intlLocale),
              formatClock(chat.scheduledStartTime, intlLocale),
              format.serviceName(chat),
              format.statusLabel(chat.status, chat.myRole === "welper"),
            ].filter(Boolean).join(" · ") : "";
            const stamp = chat && Number.isFinite(sent) ? t("sentAt", { time: sentAt.format(sent) }) : null;
            const subtitle = [context, item.body, stamp].filter(Boolean).join("\n");
            return (
              <ListItem
                style={[styles.item, !item.isRead && { borderLeftColor: colors.roles.primary[9] }]}
                icon={notificationIcon(item.category)}
                iconColor={item.isRead ? "neutral" : "primary"}
                title={item.title}
                titleWeight={item.isRead ? "medium" : "semibold"}
                subtitle={subtitle}
                subtitleLines={item.metadata?.kind === "support_reply" || context ? 0 : 3}
                value={stamp ? undefined : when}
                chevron={false}
                trailing={
                  item.isRead ? undefined : <View style={[styles.dot, { backgroundColor: colors.roles.primary[9] }]} />
                }
                accessibilityLabel={`${item.isRead ? "" : `${t("unread")}. `}${item.title}. ${subtitle}. ${stamp ? "" : when}`}
                onPress={() => open(item)}
              />
            );
          }}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={() => void refresh()}
              tintColor={colors.roles.primary[9]}
              colors={[colors.roles.primary[9]]}
              progressBackgroundColor={colors.surface}
            />
          }
          onEndReachedThreshold={0.6}
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          ListEmptyComponent={
            <EmptyState illustration={<Illustration name="notifications" />} title={t("emptyTitle")} message={t("emptyMessage")} />
          }
          ListFooterComponent={
            list.isFetchingNextPage ? (
              <SkeletonListItem />
            ) : list.isFetchNextPageError ? (
              <Button variant="soft" size="2" onPress={() => void list.fetchNextPage()} style={styles.more}>
                {tc("retry")}
              </Button>
            ) : undefined
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: SPACE["2"] },
  topBar: { flexDirection: "row", justifyContent: "space-between", paddingVertical: SPACE["2"] },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["3"] },
  body: { paddingHorizontal: 0, paddingVertical: 0 },
  list: { paddingHorizontal: PAGE_GUTTER, paddingTop: SPACE["2"], paddingBottom: SPACE["8"] },
  item: { borderLeftWidth: 3, borderLeftColor: "transparent", paddingVertical: SPACE["4"] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  more: { alignSelf: "center", marginTop: SPACE["4"] },
});
