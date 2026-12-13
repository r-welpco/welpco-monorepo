import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import { onlineManager } from "@tanstack/react-query";
import type { ChatInboxItem } from "@welpco/api-client/services/communication-service";
import {
  Avatar,
  Callout,
  EmptyState,
  Heading,
  RADIUS,
  Screen,
  SkeletonListItem,
  SPACE,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useChatInbox } from "@/data/chat";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { useCategoryDisplayName } from "@/features/explore/category-display";
import { isUnread } from "./model";

function subscribeOnline(listener: () => void) {
  return onlineManager.subscribe(listener);
}

/** "14:05" today, "Tue" this week, "Nov 2" otherwise. */
export function inboxTime(iso: string, intlLocale: string, now = new Date()): string {
  const date = new Date(iso);
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return new Intl.DateTimeFormat(intlLocale, { hour: "numeric", minute: "2-digit" }).format(date);
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  if (days < 6) return new Intl.DateTimeFormat(intlLocale, { weekday: "short" }).format(date);
  return new Intl.DateTimeFormat(intlLocale, { month: "short", day: "numeric" }).format(date);
}

/** "Sat, Dec 5" for a booking's `YYYY-MM-DD` day; empty when there is none. */
export function bookingDay(day: string | null, intlLocale: string): string {
  if (!day) return "";
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Intl.DateTimeFormat(intlLocale, { weekday: "short", month: "short", day: "numeric" }).format(
    new Date(y, m - 1, d),
  );
}

/**
 * Messages tab, both modes (docs/mobile-phase-4-plan.md, P-D5): one row per
 * booking conversation, unread first in weight, newest on top.
 */
export function InboxScreen() {
  const t = useTranslations("mobile.chat.inbox");
  const router = useRouter();
  const categoryName = useCategoryDisplayName();
  const { colors } = useTheme();
  const { mode, account } = useAuth();
  const locale = useLocale();
  const intlLocale = useMemo(() => dateLocale(locale), [locale]);
  const focused = useIsFocused();
  const inbox = useChatInbox({ poll: focused });
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline());
  const [pulling, setPulling] = useState(false);
  const myId = account?.id;

  const onRefresh = useCallback(async () => {
    setPulling(true);
    try {
      await inbox.refetch();
    } finally {
      setPulling(false);
    }
  }, [inbox]);

  const open = useCallback(
    (item: ChatInboxItem) => router.push({ pathname: "/chat/[bookingId]", params: { bookingId: item.bookingId } }),
    [router],
  );

  const renderItem = useCallback(
    ({ item }: { item: ChatInboxItem }) => {
      const unread = isUnread(item, myId);
      const name = item.otherPartyDisplayName?.trim() || item.otherPartyFirstName?.trim() || (mode === "customer" ? t("fallbackWelper") : t("fallbackCustomer"));
      const preview = item.lastMessagePreview
        ? item.lastMessageSenderId === myId
          ? t("youPrefix", { preview: item.lastMessagePreview })
          : item.lastMessagePreview
        : t("noMessagesYet");
      const when = inboxTime(item.lastMessageAt ?? item.sortAt, intlLocale);
      const bookingDate = bookingDay(item.scheduledDate, intlLocale);
      const service = item.offeringLabel ? categoryName(item.offeringLabel) : null;
      const context = service
        ? [service, bookingDate].filter(Boolean).join(" · ")
        : bookingDate ? t("bookingOn", { date: bookingDate }) : null;
      return (
        <Pressable
          onPress={() => open(item)}
          accessibilityRole="button"
          accessibilityLabel={[t(unread ? "rowLabelUnread" : "rowLabel", { name, when, preview }), context].filter(Boolean).join(". ")}
          style={({ pressed }) => [
            styles.row,
            {
              backgroundColor: pressed ? colors.roles.neutral[3] : unread ? colors.roles.primary[3] : colors.surface,
              borderColor: unread ? colors.roles.primary[6] : colors.border,
            },
          ]}
        >
          <Avatar name={name} uri={item.otherPartyPhotoUrl} size="4" decorative />
          <View style={styles.rowText}>
            <View style={styles.rowTop}>
              <Text weight={unread ? "semibold" : "medium"} numberOfLines={1} style={styles.name}>
                {name}
              </Text>
              <Text style={styles.time} size="1" color={unread ? "primary" : "muted"} weight={unread ? "semibold" : "regular"}>
                {when}
              </Text>
            </View>
            {context ? (
              <Text size="2" color="primary" weight="medium">{context}</Text>
            ) : null}
            <View style={styles.rowTop}>
              <Text
                size="2"
                color={unread ? "default" : "muted"}
                weight={unread ? "medium" : "regular"}
                numberOfLines={2}
                style={styles.preview}
              >
                {preview}
              </Text>
              {unread ? <View style={[styles.dot, { backgroundColor: colors.roles.primary[9] }]} /> : null}
            </View>
          </View>
        </Pressable>
      );
    },
    [categoryName, colors, intlLocale, mode, myId, open, t],
  );

  const header = (
    <View style={styles.header}>
      <Heading size="7" accessibilityRole="header">
        {t("title")}
      </Heading>
      <Text color="muted">{mode === "customer" ? t("subtitleCustomer") : t("subtitleWelper")}</Text>
      {!online ? <Callout tone="info">{t("offline")}</Callout> : null}
    </View>
  );

  if (inbox.isPending) {
    return (
      <Screen header={header}>
        <View accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
          {[0, 1, 2, 3].map((i) => (
            <SkeletonListItem key={i} />
          ))}
        </View>
      </Screen>
    );
  }

  if (inbox.isError && inbox.items.length === 0) {
    return (
      <Screen header={header} centered>
        <EmptyState
          icon="cloud-offline-outline"
          title={t("loadError")}
          actionLabel={t("retry")}
          onAction={() => void inbox.refetch()}
        />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false} contentStyle={styles.content}>
      <FlatList
        data={inbox.items}
        keyExtractor={(item) => item.bookingId}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={inbox.items.length === 0 ? styles.emptyContainer : undefined}
        ListEmptyComponent={
          <EmptyState
            icon="chatbubbles-outline"
            title={t("emptyTitle")}
            message={mode === "customer" ? t("emptyCustomer") : t("emptyWelper")}
          />
        }
        ListFooterComponent={
          inbox.items.length > 0 ? (
            <Text size="1" color="muted" align="center" style={styles.footer}>
              {t("keepInWelpco")}
            </Text>
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void onRefresh()}
            tintColor={colors.roles.primary[9]}
            colors={[colors.roles.primary[9]]}
            progressBackgroundColor={colors.surface}
          />
        }
      />
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { paddingTop: SPACE[2], paddingBottom: 0 },
  header: { gap: SPACE[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE[3],
    padding: SPACE[4],
    borderRadius: RADIUS.large,
    borderWidth: 1,
  },
  rowText: { flex: 1, gap: 6 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: SPACE[2] },
  name: { flex: 1 },
  time: { maxWidth: "48%", fontVariant: ["tabular-nums"], textAlign: "right" },
  preview: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  separator: { height: SPACE[3] },
  footer: { paddingVertical: SPACE[4] },
  emptyContainer: { flexGrow: 1, justifyContent: "center" },
});
