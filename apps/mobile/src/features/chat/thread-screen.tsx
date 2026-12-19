import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uuid } from "expo";
import * as Haptics from "expo-haptics";
import { useQueryClient } from "@tanstack/react-query";
import { isUserBlockedError } from "@welpco/api-client/services/user-safety-service";
import { canMessageBookingParticipant } from "@welpco/domain";
import {
  Avatar,
  Callout,
  Chip,
  ChipRow,
  EmptyState,
  FONT_FAMILY,
  IconButton,
  PAGE_GUTTER,
  RADIUS,
  Screen,
  SPACE,
  Text,
  TEXT_SIZE,
  useTheme,
  useToast,
} from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useBooking } from "@/data/bookings";
import { useChatInbox, useChatMessages, useChatThread, useMarkChatRead, useSendMessage } from "@/data/chat";
import { formatClock } from "@/features/bookings/schedule";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { PersonActionsButton } from "@/features/safety/person-actions";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { encodeTarget } from "@/links/targets";
import { useErrorMessage } from "@/lib/errors";
import { queryKeys } from "@/data/keys";
import { setOpenChat } from "@/push/foreground";
import { buildThreadItems, dayKey, MESSAGE_MAX_LENGTH, type PendingMessage, type ThreadItem } from "./model";

/** Suggested texts above an empty message box; a tap fills the box, it doesn't send. */
const CUSTOMER_REPLIES = ["thanks", "onMyWayHome", "runningLate", "seeYouSoon"] as const;
const WELPER_REPLIES = ["onMyWay", "arrived", "runningLate", "thanks"] as const;
type QuickReply = (typeof CUSTOMER_REPLIES)[number] | (typeof WELPER_REPLIES)[number];

/**
 * One booking's conversation (docs/mobile-phase-4-plan.md, P-D5). Newest at
 * the bottom; older pages load as you scroll up. Sends show at once and can
 * be retried. While on screen it refreshes every few seconds, marks the
 * thread read, and silences pushes for itself.
 */
export function ThreadScreen() {
  const { bookingId = "" } = useLocalSearchParams<{ bookingId: string }>();
  return <Conversation key={bookingId} bookingId={bookingId} />;
}

function Conversation({ bookingId }: { bookingId: string }) {
  const t = useTranslations("mobile.chat.thread");
  const tInbox = useTranslations("mobile.chat.inbox");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { colors } = useTheme();
  const { account } = useAuth();
  const locale = useLocale();
  const intlLocale = useMemo(() => dateLocale(locale), [locale]);
  const format = useBookingFormat();
  const focused = useIsFocused();
  const myId = account?.id;

  const booking = useBooking(bookingId);
  const inbox = useChatInbox();
  const inboxItem = inbox.data?.find((item) => item.bookingId === bookingId || item.bookings?.some((b) => b.bookingId === bookingId));
  const contexts = inboxItem?.bookings;
  const choices = contexts?.filter((b) => b.open || b.bookingId === bookingId) ?? [];
  const thread = useChatMessages(bookingId, { poll: focused });
  const send = useSendMessage(bookingId);
  const markRead = useMarkChatRead();
  // Only read for the block flags.
  const threadInfo = useChatThread(bookingId).data;
  const queryClient = useQueryClient();
  const tSafety = useTranslations("mobile.safety");

  const [draft, updateDraft] = useState(() => queryClient.getQueryData<string>(["draft", myId, bookingId]) ?? "");
  const setDraft = useCallback((value: string) => {
    updateDraft(value);
    queryClient.setQueryData(["draft", myId, bookingId], value);
  }, [queryClient, myId, bookingId]);
  const [pending, setPending] = useState<PendingMessage[]>([]);

  // Who's on the other side, from the booking (or the inbox row while it loads).
  const iAmWelper = booking.data ? booking.data.welperId === myId : inboxItem?.myRole === "welper";
  const otherName =
    inboxItem?.otherPartyDisplayName?.trim() ||
    (iAmWelper ? booking.data?.customerFirstName : booking.data?.welperDisplayName)?.trim() ||
    inboxItem?.otherPartyFirstName?.trim() ||
    (iAmWelper ? tInbox("fallbackCustomer") : tInbox("fallbackWelper"));
  const otherPhoto = (iAmWelper ? booking.data?.customerPhotoUrl : booking.data?.welperPhotoUrl) ?? inboxItem?.otherPartyPhotoUrl;
  const appointment = booking.data ?? inboxItem;
  const subtitle = appointment
    ? [
        format.serviceName(appointment),
        choices.length < 2 && format.date(appointment),
        choices.length < 2 && formatClock(appointment.scheduledStartTime, intlLocale),
        format.statusLabel(appointment.status, iAmWelper),
      ].filter(Boolean).join(" · ")
    : "";
  const blocked = threadInfo?.blocked === true;
  const canSend = (booking.data ? canMessageBookingParticipant(booking.data) : false) && !blocked;
  const otherUserId = booking.data ? (iAmWelper ? booking.data.customerId : booking.data.welperId) : undefined;

  // Silence pushes for this conversation while it's on screen.
  useFocusEffect(
    useCallback(() => {
      setOpenChat(contexts?.map((b) => b.bookingId) ?? bookingId);
      return () => setOpenChat(null);
    }, [bookingId, contexts]),
  );

  const [visible, setVisible] = useState<string[]>([]);
  const onVisible = useCallback(({ viewableItems }: { viewableItems: Array<{ item: ThreadItem }> }) => {
    setVisible(viewableItems.flatMap(({ item }) => item.type === "message" ? [item.id] : []));
  }, []);
  const lastMarked = useRef("");
  const { mutate } = markRead;
  useEffect(() => {
    if (!focused || !thread.isSuccess) return;
    const ids = thread.messages.filter((msg) => msg.unread && visible.includes(msg.id)).map((msg) => msg.id);
    if (!ids.length || lastMarked.current === ids.join()) return;
    lastMarked.current = ids.join();
    mutate(ids, { onError: () => { lastMarked.current = ""; } });
  }, [focused, mutate, thread.isSuccess, thread.messages, visible, thread.dataUpdatedAt]);

  // The newest page is refetched while the screen is open, so this stays fresh.
  const otherLastReadAt = thread.data?.pages[0]?.otherLastReadAt;
  const items = useMemo(
    () => buildThreadItems(thread.messages, pending, myId, otherLastReadAt),
    [myId, otherLastReadAt, pending, thread.messages],
  );

  const deliver = useCallback(
    async (message: PendingMessage) => {
      setPending((list) => list.map((p) => (p.localId === message.localId ? { ...p, status: "sending" } : p)));
      try {
        await send.mutateAsync(message);
        setPending((list) => list.filter((p) => p.localId !== message.localId));
      } catch (error) {
        setPending((list) => list.map((p) => (p.localId === message.localId ? { ...p, status: "failed" } : p)));
        if (isUserBlockedError(error)) {
          // The other person blocked while this was open: show the closed note.
          void queryClient.invalidateQueries({ queryKey: queryKeys.chatThread(bookingId) });
          toast.show({ message: tSafety("conversationClosed"), tone: "danger" });
          return;
        }
        // The failed bubble keeps its retry action. A later poll may confirm delivery.
        toast.show({ message: errorMessage(error, t("failed")), tone: "danger", duration: 4000 });
      }
    },
    [bookingId, errorMessage, queryClient, send, t, tSafety, toast],
  );

  const over = draft.length - MESSAGE_MAX_LENGTH;
  const content = draft.trim();
  const sendDisabled = content.length === 0 || over > 0;

  const onSend = useCallback(() => {
    if (sendDisabled) return;
    const message: PendingMessage = {
      localId: uuid.v4(),
      content,
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    setPending((list) => [...list, message]);
    setDraft("");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void deliver(message);
  }, [content, deliver, sendDisabled, setDraft]);

  const dayLabel = useCallback(
    (day: string) => {
      const today = dayKey(new Date().toISOString());
      const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
      if (day === today) return t("today");
      if (day === yesterday) return t("yesterday");
      const [y, m, d] = day.split("-").map(Number);
      return new Intl.DateTimeFormat(intlLocale, { weekday: "long", month: "long", day: "numeric" }).format(
        new Date(y!, m! - 1, d!, 12),
      );
    },
    [intlLocale, t],
  );
  const timeLabel = useCallback(
    (iso: string) => new Intl.DateTimeFormat(intlLocale, { hour: "numeric", minute: "2-digit" }).format(new Date(iso)),
    [intlLocale],
  );

  const renderItem = useCallback(
    ({ item }: { item: ThreadItem }) => {
      if (item.type === "day") {
        return (
          <Text size="1" color="muted" weight="semibold" style={[styles.day, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="header">
            {dayLabel(item.day)}
          </Text>
        );
      }
      const context = contexts && contexts.length > 1 && item.contextId
        ? contexts.find((b) => b.bookingId === item.contextId) : null;
      const mine = item.mine;
      const failed = item.status === "failed";
      const bubble = (
        <View
          style={[
            styles.bubble,
            mine
              ? [styles.mine, { backgroundColor: failed ? colors.roles.danger[3] : colors.roles.primary[9] }]
              : [styles.theirs, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }],
            mine && !item.groupEnd && styles.mineJoinedBelow,
            mine && !item.groupStart && styles.mineJoinedAbove,
            !mine && !item.groupEnd && styles.theirsJoinedBelow,
            !mine && !item.groupStart && styles.theirsJoinedAbove,
            item.status === "sending" && styles.sending,
          ]}
        >
          <Text
            selectable
            style={{ color: mine && !failed ? colors.contrast.primary : colors.text }}
          >
            {item.content}
          </Text>
        </View>
      );
      const label = t("messageLabel", {
        sender: mine ? t("you") : otherName,
        time: timeLabel(item.createdAt),
        content: item.content,
      });
      return (
        <View>
          {context && (
            <Text size="1" align="center" color="primary" weight="medium" style={{ paddingVertical: SPACE[2] }}>
              {[format.serviceName(context), format.date(context), formatClock(context.scheduledStartTime, intlLocale)].filter(Boolean).join(" · ")}
            </Text>
          )}
          {item.startsUnread && <Text align="center" color="primary" weight="semibold">{t("newMessages")}</Text>}
          <View style={[styles.messageRow, mine ? styles.rowMine : styles.rowTheirs, item.groupStart ? styles.groupGap : null]}>
            {failed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${label}. ${t("failed")}`}
                onPress={() => {
                  const message = pending.find((p) => p.localId === item.id);
                  if (message) void deliver(message);
                }}
              >
                {bubble}
              </Pressable>
            ) : (
              <View accessible accessibilityLabel={item.seen ? `${label}. ${t("seen")}` : label}>
                {bubble}
              </View>
            )}
            {item.groupEnd || item.seen || item.status !== "sent" ? (
              <Text size="1" color={failed ? "danger" : "muted"} style={mine ? styles.metaMine : styles.metaTheirs}>
                {item.status === "sending" ? t("sending") : failed ? t("failed") : [item.groupEnd ? timeLabel(item.createdAt) : null, item.seen ? t("seen") : null].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
        </View>
      );
    },
    [contexts, format, intlLocale, colors, dayLabel, deliver, otherName, pending, t, timeLabel],
  );

  const openBooking = () =>
    router.push({ pathname: "/open", params: { target: encodeTarget({ kind: "booking", bookingId }) } });

  const header = (
    <View>
      <View style={styles.topBar}>
        <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        <Pressable
          style={styles.who}
          onPress={openBooking}
          accessibilityRole="button"
          accessibilityLabel={[otherName, subtitle].filter(Boolean).join(", ")}
          accessibilityHint={t("openBooking")}
        >
          <Avatar name={otherName} uri={otherPhoto} size="2" decorative />
          <View style={styles.whoText}>
            <Text weight="semibold" numberOfLines={1} accessibilityRole="header">
              {otherName}
            </Text>
            {subtitle ? (
              <Text numberOfLines={2} size="1" color="muted">
                {subtitle}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <IconButton icon="information-circle-outline" accessibilityLabel={t("openBooking")} onPress={openBooking} />
        <PersonActionsButton userId={otherUserId} name={otherName} bookingId={bookingId} />
      </View>
      {choices.length > 1 && (
        <ChipRow accessibilityLabel={t("context")}>
          {choices.sort((a, b) => Number(b.bookingId === bookingId) - Number(a.bookingId === bookingId)).map((b) => (
            <Chip key={b.bookingId} selected={b.bookingId === bookingId}
              label={[format.date(b), formatClock(b.scheduledStartTime, intlLocale),
                choices.some((other) => other.bookingId !== b.bookingId && other.scheduledDate === b.scheduledDate && other.scheduledStartTime === b.scheduledStartTime) && format.serviceName(b),
              ].filter(Boolean).join(" · ")}
              accessibilityLabel={[format.date(b), formatClock(b.scheduledStartTime, intlLocale), format.serviceName(b)].filter(Boolean).join(" · ")}
              onPress={() => {
                // The draft follows the person, not the booking it was typed under.
                if (draft && b.bookingId !== bookingId) {
                  queryClient.setQueryData(["draft", myId, b.bookingId], draft);
                  queryClient.setQueryData(["draft", myId, bookingId], "");
                }
                router.setParams({ bookingId: b.bookingId });
              }} />
          ))}
        </ChipRow>
      )}
    </View>
  );

  const footer = canSend ? (
    <Composer
      value={draft}
      onChange={setDraft}
      onSend={onSend}
      disabled={sendDisabled}
      overBy={over}
      otherName={otherName}
      quickReplies={iAmWelper ? WELPER_REPLIES : CUSTOMER_REPLIES}
    />
  ) : (
    <ClosedNotice
      message={
        blocked
          ? threadInfo?.blockedByMe
            ? tSafety("blockedByMe", { name: otherName })
            : tSafety("conversationClosed")
          : undefined
      }
    />
  );

  let body;
  if (thread.isPending) {
    body = (
      <View style={styles.center} accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
        <ActivityIndicator color={colors.roles.primary[9]} />
      </View>
    );
  } else if (thread.isError && items.length === 0) {
    body = (
      <View style={styles.center}>
        <EmptyState icon="cloud-offline-outline" title={t("loadError")} actionLabel={t("retry")} onAction={() => void thread.refetch()} />
      </View>
    );
  } else if (items.length === 0) {
    body = (
      <View style={styles.center}>
        <EmptyState icon="chatbubble-ellipses-outline" title={t("emptyTitle")} message={t("emptyHint")} />
      </View>
    );
  } else {
    body = (
      <FlatList
        inverted
        onViewableItemsChanged={onVisible}
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={0.3}
        onEndReached={() => {
          if (thread.hasNextPage && !thread.isFetchingNextPage) void thread.fetchNextPage();
        }}
        ListFooterComponent={
          thread.isFetchingNextPage ? (
            <View style={styles.older} accessibilityLabel={t("loadingOlder")}>
              <ActivityIndicator color={colors.roles.primary[9]} />
            </View>
          ) : undefined
        }
      />
    );
  }

  return (
    <Screen header={header} footer={footer} scroll={false} contentStyle={styles.content}>
      {body}
    </Screen>
  );
}

function Composer({
  value,
  onChange,
  onSend,
  disabled,
  overBy,
  otherName,
  quickReplies,
}: {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  disabled: boolean;
  overBy: number;
  otherName: string;
  quickReplies: readonly QuickReply[];
}) {
  const t = useTranslations("mobile.chat.thread");
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.composer,
        { borderTopColor: colors.border, backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, SPACE[2]) },
      ]}
    >
      {value.length === 0 ? (
        <ChipRow accessibilityLabel={t("quickRepliesLabel")}>
          {quickReplies.map((key) => (
            <Chip key={key} label={t(`quick.${key}`)} onPress={() => onChange(t(`quick.${key}`))} />
          ))}
        </ChipRow>
      ) : null}
      {overBy > 0 ? (
        <Text size="1" color="danger" accessibilityLiveRegion="polite">
          {t("tooLong", { count: overBy })}
        </Text>
      ) : null}
      <View style={styles.composerRow}>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={t("placeholder")}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={t("composerLabel", { name: otherName })}
          multiline
          maxLength={MESSAGE_MAX_LENGTH + 200}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.roles.neutral[7] },
          ]}
        />
        <IconButton
          icon="arrow-up"
          variant="solid"
          accessibilityLabel={t("send")}
          onPress={onSend}
          disabled={disabled}
        />
      </View>
    </View>
  );
}

function ClosedNotice({ message }: { message?: string }) {
  const t = useTranslations("mobile.chat.thread");
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.closed, { paddingBottom: Math.max(insets.bottom, SPACE[3]) }]}>
      <Callout tone="info">{message ?? t("closed")}</Callout>
    </View>
  );
}

const BUBBLE_RADIUS = RADIUS.large;
const JOINED_RADIUS = RADIUS.small;

const styles = StyleSheet.create({
  content: { paddingVertical: 0, paddingHorizontal: 0, gap: 0 },
  topBar: { flexDirection: "row", alignItems: "center", gap: SPACE[2] },
  who: { flex: 1, flexDirection: "row", alignItems: "center", gap: SPACE[2], minHeight: 44 },
  whoText: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: PAGE_GUTTER },
  list: { paddingHorizontal: PAGE_GUTTER, paddingVertical: SPACE[3] },
  older: { paddingVertical: SPACE[3] },
  day: {
    borderWidth: StyleSheet.hairlineWidth, alignSelf: "center", marginVertical: SPACE[3], paddingHorizontal: SPACE[3],
    paddingVertical: SPACE[1], borderRadius: RADIUS.full, textAlign: "center",
  },
  messageRow: { maxWidth: "86%", marginTop: 2 },
  groupGap: { marginTop: SPACE[3] },
  rowMine: { alignSelf: "flex-end", alignItems: "flex-end" },
  rowTheirs: { alignSelf: "flex-start", alignItems: "flex-start" },
  bubble: { paddingHorizontal: SPACE[4], paddingVertical: 10, borderRadius: BUBBLE_RADIUS },
  mine: { borderBottomRightRadius: RADIUS.small },
  theirs: { borderBottomLeftRadius: RADIUS.small },
  mineJoinedBelow: { borderBottomRightRadius: JOINED_RADIUS },
  mineJoinedAbove: { borderTopRightRadius: JOINED_RADIUS },
  theirsJoinedBelow: { borderBottomLeftRadius: JOINED_RADIUS },
  theirsJoinedAbove: { borderTopLeftRadius: JOINED_RADIUS },
  sending: { opacity: 0.7 },
  metaMine: { fontVariant: ["tabular-nums"], marginTop: SPACE[1], marginRight: SPACE[1] },
  metaTheirs: { fontVariant: ["tabular-nums"], marginTop: SPACE[1], marginLeft: SPACE[1] },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: PAGE_GUTTER,
    paddingTop: SPACE[2],
    gap: SPACE[1],
  },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: SPACE[2] },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    paddingHorizontal: SPACE[4],
    paddingTop: Platform.OS === "ios" ? 11 : 8,
    paddingBottom: Platform.OS === "ios" ? 11 : 8,
    fontFamily: FONT_FAMILY.regular,
    fontSize: TEXT_SIZE["3"].fontSize,
  },
  closed: { paddingHorizontal: PAGE_GUTTER, paddingTop: SPACE[2] },
});
