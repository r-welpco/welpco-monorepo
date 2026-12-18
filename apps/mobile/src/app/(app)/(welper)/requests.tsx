import { Illustration } from "@/components/illustration";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useOnline } from "@/lib/use-online";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useFocusEffect, useIsFocused, useRouter, type Href } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { BookingItem } from "@welpco/api-client/services/booking-service";
import { Badge, Callout, EmptyState, Heading, Screen, SPACE, Text, useTheme } from "@welpco/ui-native";
import { jobKeys, usePendingRequests } from "@/data/jobs";
import { DeclineSheet } from "@/features/jobs/decline-sheet";
import { useNow } from "@/features/jobs/use-now";
import { sortRequests } from "@/features/jobs/grouping";
import { RequestCard, RequestCardSkeleton } from "@/features/jobs/request-card";
import { RespondNoticeBanner } from "@/features/jobs/respond-notice";
import { useJobFormat } from "@/features/jobs/use-job-format";
import { useRespondToRequest } from "@/features/jobs/use-respond";
import { useTranslations } from "@/i18n";

/** Availability editor (built alongside, Phase 3 W-D4). */
const AVAILABILITY_ROUTE = "/account/availability" as Href;

/** Requests tab: pending requests as cards to accept or decline (W-D1). Polls every 60 s while focused. */
export default function RequestsTab() {
  const t = useTranslations("mobile.jobs.requests");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const format = useJobFormat();
  const focused = useIsFocused();
  const online = useOnline();
  const [pulling, setPulling] = useState(false);
  const [declining, setDeclining] = useState<BookingItem | null>(null);

  const query = usePendingRequests({ poll: focused });
  const queryClient = useQueryClient();
  // Native tabs stay mounted: refresh stale data whenever the tab comes back into view.
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({ queryKey: jobKeys.requests(), stale: true, type: "active" });
    }, [queryClient]),
  );
  const now = useNow(30_000, focused);
  const requests = useMemo(() => sortRequests(query.data?.data ?? [], now), [query.data, now]);
  const respond = useRespondToRequest();
  const busyId = respond.acceptingId ?? respond.decliningId ?? null;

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

  const count = requests.length;
  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        {count > 0 ? (
          <View accessible accessibilityLabel={t("countLabel", { count })}>
            <Badge tone="warning">{String(count)}</Badge>
          </View>
        ) : null}
      </View>
      {query.isSuccess ? (
        <Text color="muted" accessibilityLiveRegion="polite">
          {t("subtitle", { count })}
        </Text>
      ) : null}
    </View>
  );

  const listHeader =
    !online || respond.notice ? (
      <View style={styles.pinned}>
        {!online ? <Callout tone="info">{tShell("offline")}</Callout> : null}
        <RespondNoticeBanner notice={respond.notice} onDismiss={respond.dismissNotice} />
      </View>
    ) : undefined;

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <View style={styles.skeletons} accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
        {[0, 1].map((i) => (
          <RequestCardSkeleton key={i} />
        ))}
      </View>
    );
  } else if (query.isError && count === 0) {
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
        data={requests}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <RequestCard
            now={now}
            booking={item}
            format={format}
            onOpen={open}
            onAccept={respond.accept}
            onDecline={setDeclining}
            accepting={respond.acceptingId === item.id}
            disabled={busyId !== null && busyId !== item.id}
          />
        )}
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.roles.primary[9]} />}
        ListEmptyComponent={
          <EmptyState
            illustration={<Illustration name="requests" />}
            title={t("emptyTitle")}
            message={t("emptyMessage")}
            actionLabel={t("updateAvailability")}
            onAction={() => router.push(AVAILABILITY_ROUTE)}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    );
  }

  return (
    <Screen scroll={false} header={header} contentStyle={styles.content}>
      {body}
      <DeclineSheet
        booking={declining}
        onClose={() => setDeclining(null)}
        onDecline={respond.decline}
        busy={!!declining && respond.decliningId === declining.id}
      />
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  header: { gap: SPACE["1"], paddingTop: SPACE["2"] },
  titleRow: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  content: { paddingVertical: 0 },
  pinned: { gap: SPACE["3"], marginBottom: SPACE["4"] },
  skeletons: { gap: SPACE["4"], paddingTop: SPACE["3"] },
  listContent: { flexGrow: 1, paddingTop: SPACE["3"], paddingBottom: SPACE["6"] },
  separator: { height: SPACE["4"] },
});
