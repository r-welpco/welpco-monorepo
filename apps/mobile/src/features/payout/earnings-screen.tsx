import { Illustration } from "@/components/illustration";
import { useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { formatCadFromCents, parseDateOnly } from "@welpco/domain";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Heading,
  Icon,
  IconButton,
  ListItem,
  ListSection,
  Screen,
  Skeleton,
  SPACE,
  Stat,
  Text,
  useTheme,
} from "@welpco/ui-native";
import { usePayoutStatus, useWelperEarnings } from "@/data/welper";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { EARNING_TONE, earningDate } from "./earnings";
import { payoutState } from "./status";

/**
 * Earnings: what's on the way, when it lands, what has been paid, and one
 * line per paid job. Read-only; the payout account lives on the Payouts screen.
 */
export function EarningsScreen() {
  const t = useTranslations("mobile.payout.earnings");
  const tc = useTranslations("mobile.shell.common");
  const router = useRouter();
  const { colors } = useTheme();
  const format = useBookingFormat();
  const earnings = useWelperEarnings();
  const payout = usePayoutStatus();
  const [refreshing, setRefreshing] = useState(false);

  const first = earnings.data?.pages[0];
  const summary = first?.summary;
  const items = useMemo(() => earnings.data?.pages.flatMap((page) => page.items) ?? [], [earnings.data]);
  const money = (cents: number) => formatCadFromCents(cents, format.locale);
  const day = (iso: string, long = false) => {
    const date = parseDateOnly(iso);
    if (!date) return "";
    return new Intl.DateTimeFormat(
      format.intlLocale,
      long ? { weekday: "long", month: "long", day: "numeric" } : { month: "short", day: "numeric" },
    ).format(date);
  };
  const account = useTranslations("mobile.payout");
  const nextAmount = summary ? money(summary.nextPayoutDate ? summary.nextPayoutCents : summary.upcomingCents) : "";
  const nextDate = summary?.nextPayoutDate
    ? t("expectedOn", { date: day(summary.nextPayoutDate, true) })
    : t(summary?.upcomingCents ? "datePending" : "nothingOnTheWay");
  const state = payout.data ? payoutState(payout.data) : null;

  async function onRefresh() {
    setRefreshing(true);
    await Promise.all([earnings.refetch(), payout.refetch()]);
    setRefreshing(false);
  }

  const header = (
    <View style={styles.topBar}>
      <IconButton icon="chevron-back" variant="surface" accessibilityLabel={tc("back")} onPress={() => router.back()} />
    </View>
  );

  return (
    <Screen
      header={header}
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
        <Heading size="7" accessibilityRole="header">
          {t("title")}
        </Heading>
        <Text color="muted">{t("subtitle")}</Text>
      </View>

      {!summary ? (
        earnings.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            color="danger"
            title={t("loadError")}
            actionLabel={tc("retry")}
            onAction={() => void earnings.refetch()}
          />
        ) : (
          <View style={styles.skeleton}>
            <Skeleton height={132} radius="large" />
            <Skeleton height={88} radius="large" />
            <Skeleton height={180} radius="large" />
          </View>
        )
      ) : (
        <>
          <Card
            tone="brand"
            size="4"
            style={styles.hero}
            accessible
            accessibilityLabel={`${t("nextPayout")}, ${nextAmount}. ${nextDate}`}
          >
            <View style={styles.label}>
              <Icon name="wallet-outline" size={20} color={colors.onBrandSurfaceMuted} />
              <Text size="2" weight="medium" color="onBrandMuted" style={styles.labelText}>
                {t("nextPayout")}
              </Text>
            </View>
            <Text size="8" weight="semibold" color="onBrand" style={styles.tabular}>
              {nextAmount}
            </Text>
            <Text size="2" color="onBrandMuted">
              {nextDate}
            </Text>
          </Card>

          {state && state !== "connected" ? (
            <View style={styles.block}>
              <Callout tone={state === "inReview" ? "info" : "warning"} title={account(`state.${state}.label`)}>
                {state === "notConnected" ? t("notConnected") : account(`state.${state}.title`)}
              </Callout>
              <Button variant="soft" onPress={() => router.push("/account/payout" as Href)}>
                {state === "notConnected" ? t("setUpPayouts") : account("title")}
              </Button>
            </View>
          ) : null}
          {state === "connected" ? (
            <Badge tone="success">{account("state.connected.title")}</Badge>
          ) : null}
          <View style={styles.stats}>
            <Card style={styles.stat}>
              <Stat label={t("paidOut")} value={money(summary.paidCents)} />
            </Card>
            <Card style={styles.stat}>
              <Stat label={t("onTheWay")} value={money(summary.upcomingCents)} />
            </Card>
          </View>

          {summary.onHoldCents > 0 ? (
            <Callout tone="info">{t("onHoldNote", { amount: money(summary.onHoldCents) })}</Callout>
          ) : null}

          {items.length === 0 ? (
            <EmptyState illustration={<Illustration name="earnings" />} title={t("emptyTitle")} message={t("emptyMessage")} />
          ) : (
            <ListSection header={t("historyHeader")}>
              {items.map((item) => {
                const when = earningDate(item);
                const job = item.scheduledDate ? t("jobOn", { date: day(item.scheduledDate) }) : null;
                const payoutLine = when
                  ? t(when.kind === "paid" ? "paidOn" : "expectedShort", { date: day(when.date) })
                  : null;
                const subtitle = [job, payoutLine].filter(Boolean).join(" · ");
                const status = t(`status.${item.status}`);
                const title = format.serviceName({ offeringLabel: item.offeringLabel });
                return (
                  <ListItem
                    key={item.bookingId}
                    title={title}
                    subtitle={subtitle || undefined}
                    trailing={
                      <View style={styles.trailing}>
                        <Text weight="semibold" style={styles.tabular}>
                          {money(item.netCents)}
                        </Text>
                        <Badge size="1" tone={EARNING_TONE[item.status]}>
                          {status}
                        </Badge>
                      </View>
                    }
                    chevron={false}
                    onPress={() => router.push(`/jobs/${item.bookingId}` as Href)}
                    accessibilityLabel={[title, money(item.netCents), status, subtitle].filter(Boolean).join(", ")}
                    accessibilityHint={t("openJobHint")}
                  />
                );
              })}
            </ListSection>
          )}

          {earnings.hasNextPage ? (
            <Button
              variant="soft"
              color="neutral"
              loading={earnings.isFetchingNextPage}
              onPress={() => void earnings.fetchNextPage()}
            >
              {t("showMore")}
            </Button>
          ) : null}

          <Text size="2" color="muted">
            {t("schedule")}
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  titles: { gap: SPACE["2"] },
  skeleton: { gap: SPACE["4"] },
  hero: { gap: SPACE["2"] },
  label: { flexDirection: "row", alignItems: "center", gap: SPACE["2"] },
  labelText: { flexShrink: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["3"] },
  stat: { flexGrow: 1, flexBasis: 138 },
  block: { gap: SPACE["3"] },
  trailing: { alignItems: "flex-end", gap: SPACE["1"] },
});
