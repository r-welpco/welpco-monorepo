import { useCallback } from "react";
import { Linking, StyleSheet, View } from "react-native";
import {
  Badge,
  Banner,
  Button,
  Callout,
  Card,
  Heading,
  Icon,
  Screen,
  Skeleton,
  SPACE,
  Text,
  TextLink,
  Timeline,
  useTheme,
  useToast,
  type BadgeTone,
} from "@welpco/ui-native";
import { useBackgroundCheck, useBackgroundCheckInvite, usePayForBackgroundCheck } from "@/data/welper-setup";
import { BackHeader } from "@/features/welper-setup/back-header";
import { backgroundCheckStep, formatCents, type BackgroundCheckStep } from "@/features/welper-setup/forms";
import { useRefetchOnFocus } from "@/features/welper-home/hooks";
import { openInAppBrowser } from "@/features/welper-home/in-app-browser";
import { useLocale, useTranslations } from "@/i18n";
import { SUPPORT_EMAIL } from "@/lib/config";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

const TONE: Record<BackgroundCheckStep, BadgeTone> = {
  notRequired: "neutral",
  unpaid: "neutral",
  continue: "warning",
  emailSent: "warning",
  inviteProblem: "danger",
  inProgress: "info",
  passed: "success",
  failed: "danger",
  expired: "warning",
};

/**
 * Background check: price, where it stands, and the next step. Payment
 * (Stripe) and the check itself (Certn) open on their own pages in the
 * in-app browser.
 */
export default function BackgroundCheckScreen() {
  const t = useTranslations("mobile.setup");
  const tc = useTranslations("mobile.setup.check");
  const locale = useLocale();
  const toast = useToast();
  const { colors } = useTheme();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const check = useBackgroundCheck();
  const pay = usePayForBackgroundCheck();
  const invite = useBackgroundCheckInvite();
  const { refetch } = check;
  useRefetchOnFocus(useCallback(() => void refetch(), [refetch]));

  const tint = colors.roles.primary[11];
  const status = check.data;
  const step = status ? backgroundCheckStep(status) : null;
  const price = status ? formatCents(status.pricing.chargePriceCents, status.pricing.currency, locale) : "";
  const listPrice =
    status && status.pricing.promoEnabled && status.pricing.listPriceCents > status.pricing.chargePriceCents
      ? formatCents(status.pricing.listPriceCents, status.pricing.currency, locale)
      : null;

  const fail = (error: unknown, fallback: string) => {
    if (!handleGuard(error)) toast.show({ message: errorMessage(error, fallback), tone: "danger" });
  };

  async function handlePay() {
    try {
      await pay.mutateAsync({ locale, tint });
    } catch (error) {
      fail(error, tc("openFailed"));
    }
  }

  async function handleInvite(action: "retry" | "resend") {
    try {
      await invite.mutateAsync(action);
      if (action === "resend") toast.show({ message: tc("emailResent"), tone: "success" });
    } catch (error) {
      fail(error, tc("actionFailed"));
    }
  }

  async function openForm(url: string) {
    try {
      await openInAppBrowser(url, { tint });
    } catch {
      toast.show({ message: tc("openFailed"), tone: "danger" });
    }
    void refetch();
  }

  const startable = step === "unpaid" || step === "expired";

  return (
    <Screen header={<BackHeader label={t("back")} />}>
      <Heading size="7">{tc("title")}</Heading>
      <Text color="muted">{tc("help")}</Text>

      {check.isLoading ? (
        <Skeleton height={160} />
      ) : check.isError || !status || !step ? (
        <Banner tone="danger" title={t("loadFailed")} actionLabel={t("retry")} onAction={() => void refetch()} />
      ) : (
        <>
          <Card>
            <View style={styles.block}>
              <Badge tone={TONE[step]}>{tc(`state.${step}.title`)}</Badge>
              <Text>{tc(`state.${step}.message`)}</Text>
              {status.failureReason && step === "inviteProblem" ? (
                <Text size="2" color="muted">
                  {status.failureReason}
                </Text>
              ) : null}
              {step === "continue" && status.certnApplicantUrl ? (
                <Button onPress={() => void openForm(status.certnApplicantUrl!)}>{tc("state.continue.action")}</Button>
              ) : null}
              {step === "emailSent" ? (
                <Button variant="soft" onPress={() => void handleInvite("resend")} loading={invite.isPending}>
                  {tc("state.emailSent.action")}
                </Button>
              ) : null}
              {step === "inviteProblem" ? (
                <Button onPress={() => void handleInvite("retry")} loading={invite.isPending}>
                  {tc("state.inviteProblem.action")}
                </Button>
              ) : null}
            </View>
          </Card>

          {startable ? (
            <>
              <Card>
                <View style={styles.block}>
                  <Timeline
                    numbered
                    items={(["pay", "form", "result"] as const).map((key) => ({ title: tc(`steps.${key}`) }))}
                  />
                  <View style={[styles.priceRow, { backgroundColor: colors.roles.primary[3] }]}>
                    <Text color="muted">{tc("price")}</Text>
                    <View style={styles.priceValue}>
                      <Heading size="6" color="primary" style={styles.amount}>{price}</Heading>
                      {listPrice ? (
                        <Text size="2" color="muted">
                          {tc("priceWas", { price: listPrice })}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
              </Card>
              <Button onPress={() => void handlePay()} loading={pay.isPending}>
                {tc("pay", { price })}
              </Button>
              <View style={styles.note}>
                <Icon name="lock-closed-outline" size={16} color="muted" />
                <Text size="2" color="muted" style={styles.stepText}>
                  {tc("payNote")}
                </Text>
              </View>
            </>
          ) : null}
          {step === "failed" ? <Callout tone="danger">{tc("state.failed.message")}</Callout> : null}
        </>
      )}
      <Text size="2" color="muted" align="center">
        {t("supportPrompt")}{" "}
        <TextLink onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>{t("contactSupport")}</TextLink>
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACE["3"] },
  stepText: { flex: 1 },
  priceRow: {
    flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"], justifyContent: "space-between",
    alignItems: "baseline", padding: SPACE["3"], borderRadius: 12, marginTop: SPACE["2"],
  },
  amount: { fontVariant: ["tabular-nums"] },
  priceValue: { alignItems: "flex-end" },
  note: { flexDirection: "row", gap: SPACE["2"], alignItems: "flex-start" },
});
