import { Badge, ListItem, ListSection } from "@welpco/ui-native";
import { canRespondToDispute, type DisputeItem } from "@welpco/api-client/services/dispute-service";
import { useAuth } from "@/auth/auth-context";
import { useTranslations } from "@/i18n";
import { disputeStatusTone, isDisputeActive } from "./status";

/**
 * The problem report on a booking, for either person: what was reported, its
 * status, and the other person's answer (or the way to give it).
 */
export function ProblemReportSection({
  report,
  formatAt,
  onOpen,
  onAnswer,
}: {
  report: DisputeItem;
  formatAt: (iso: string) => string;
  /** Opens the full report: description, files and the answer. */
  onOpen: () => void;
  /** Opens the answer form; shown only to the person who can still answer. */
  onAnswer: () => void;
}) {
  const t = useTranslations("mobile.dispute.section");
  const tStatus = useTranslations("dashboard.disputes.status");
  const { account } = useAuth();
  const isFiler = !!account && report.filerId === account.id;
  const canAnswer = canRespondToDispute(report, account?.id);
  const response = report.response;

  return (
    <ListSection header={t("header")} footer={isDisputeActive(report) ? t("footer") : undefined}>
      <ListItem
        title={report.subject}
        subtitle={t("reportedOn", { date: formatAt(report.createdAt) })}
        onPress={onOpen}
        trailing={
          <Badge tone={disputeStatusTone(report.status)} size="1">
            {tStatus(report.status)}
          </Badge>
        }
      />
      {response ? (
        <ListItem
          title={isFiler ? t("theirAnswer") : t("yourAnswer")}
          subtitle={`${response.message}\n${t("answeredOn", { date: formatAt(response.respondedAt) })}`}
          subtitleLines={4}
          onPress={onOpen}
        />
      ) : canAnswer ? (
        <ListItem
          icon="chatbubble-ellipses-outline"
          iconColor="warning"
          title={t("giveYourSide")}
          subtitle={t("giveYourSideHint")}
          onPress={onAnswer}
        />
      ) : isFiler && report.status === "open" ? (
        <ListItem title={t("theirAnswer")} subtitle={t("notAnsweredYet")} />
      ) : null}
    </ListSection>
  );
}
