import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Badge, Button, Card, EmptyState, Heading, IconButton, Screen, Skeleton, SPACE, Text } from "@welpco/ui-native";
import { canRespondToDispute } from "@welpco/api-client/services/dispute-service";
import { useAuth } from "@/auth/auth-context";
import { useBookingDispute } from "@/data/bookings";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { EvidenceFiles } from "./evidence-files";
import { hasEvidenceFiles } from "./evidence-view";
import { DISPUTE_CATEGORIES } from "./dispute-form";
import { disputeStatusTone } from "./status";

/** File links last 15 minutes; reloading keeps them usable while the screen stays open. */
const REFRESH_MS = 10 * 60 * 1000;

/**
 * The problem report on a booking, for either person: what was reported with
 * its files, and the other person's answer with theirs.
 */
export function ProblemReportScreen({ bookingId, onAnswer }: { bookingId: string; onAnswer: () => void }) {
  const t = useTranslations("mobile.dispute.detail");
  const tSection = useTranslations("mobile.dispute.section");
  const tAnswer = useTranslations("mobile.dispute.answer");
  const tCategory = useTranslations("mobile.dispute.categories");
  const tStatus = useTranslations("dashboard.disputes.status");
  const tShell = useTranslations("mobile.shell.common");
  const router = useRouter();
  const format = useBookingFormat();
  const { account } = useAuth();
  const dispute = useBookingDispute(bookingId, true);
  const report = dispute.data ?? null;

  // The cached report can carry links that already expired, and the other person may
  // have answered since: reload whenever the screen comes into view, then on a timer.
  const { refetch } = dispute;
  useFocusEffect(
    useCallback(() => {
      void refetch();
      const timer = setInterval(() => void refetch(), REFRESH_MS);
      return () => clearInterval(timer);
    }, [refetch]),
  );

  const topBar = (
    <View style={styles.topBar}>
      <IconButton icon="chevron-back" variant="surface" accessibilityLabel={tShell("back")} onPress={() => router.back()} />
    </View>
  );

  if (!report) {
    return (
      <Screen header={topBar}>
        {dispute.isPending ? (
          <View style={styles.block}>
            <Skeleton width="70%" height={32} />
            <Skeleton height={96} radius="large" />
            <Skeleton height={96} radius="large" />
          </View>
        ) : dispute.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            color="danger"
            title={tShell("loadError")}
            actionLabel={tShell("retry")}
            onAction={() => void dispute.refetch()}
          />
        ) : (
          <EmptyState icon="flag-outline" title={t("notFound")} />
        )}
      </Screen>
    );
  }

  const at = (iso: string) => format.instant(iso, null, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const isFiler = !!account && report.filerId === account.id;
  const canAnswer = canRespondToDispute(report, account?.id);
  const response = report.response;
  const known = DISPUTE_CATEGORIES.find((value) => value === report.category);
  const category = known ? tCategory(`${known}.title`) : null;

  return (
    <Screen header={topBar}>
      <View style={styles.block}>
        <View style={styles.badge}>
          <Badge tone={disputeStatusTone(report.status)}>{tStatus(report.status)}</Badge>
        </View>
        <Heading size="6" accessibilityRole="header">
          {report.subject}
        </Heading>
        <Text size="2" color="muted">
          {[category, t("reportedOn", { date: at(report.createdAt) })].filter(Boolean).join(" · ")}
        </Text>
      </View>

      <Card style={styles.block}>
        <Text weight="semibold" accessibilityRole="header">
          {t("whatHappened")}
        </Text>
        <Text selectable color={report.description?.trim() ? undefined : "muted"}>
          {report.description?.trim() || tAnswer("noDescription")}
        </Text>
        {hasEvidenceFiles(report.evidence) ? <EvidenceFiles evidence={report.evidence} /> : null}
      </Card>

      {response ? (
        <Card style={styles.block}>
          <Text weight="semibold" accessibilityRole="header">
            {isFiler ? tSection("theirAnswer") : tSection("yourAnswer")}
          </Text>
          <Text selectable>{response.message}</Text>
          <Text size="2" color="muted">
            {tSection("answeredOn", { date: at(response.respondedAt) })}
          </Text>
          <EvidenceFiles evidence={response.evidence} />
        </Card>
      ) : canAnswer ? (
        <Card style={styles.block}>
          <Text color="muted">{tSection("giveYourSideHint")}</Text>
          <Button onPress={onAnswer}>{tSection("giveYourSide")}</Button>
        </Card>
      ) : isFiler && report.status === "open" ? (
        <Card style={styles.block}>
          <Text weight="semibold" accessibilityRole="header">
            {tSection("theirAnswer")}
          </Text>
          <Text color="muted">{tSection("notAnsweredYet")}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  block: { gap: SPACE["3"] },
  badge: { flexDirection: "row" },
});
