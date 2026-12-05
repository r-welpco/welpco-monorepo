import { useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  Badge,
  BottomBar,
  Button,
  Callout,
  Card,
  Heading,
  Icon,
  IconButton,
  Screen,
  Skeleton,
  SkeletonText,
  SPACE,
  Stat,
  Text,
  useTheme,
  useToast,
  type IconName,
  type SemanticRole,
} from "@welpco/ui-native";
import { usePayoutStatus, useStartPayoutOnboarding } from "@/data/welper";
import { useLocale, useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { PayoutOverviewCard } from "./overview-card";
import { PAYOUT_CTA, PAYOUT_TONE, payoutState, type PayoutState } from "./status";

const STATE_ICON: Record<PayoutState, { icon: IconName; role: SemanticRole }> = {
  notConnected: { icon: "wallet-outline", role: "primary" },
  actionNeeded: { icon: "alert-circle-outline", role: "warning" },
  inReview: { icon: "hourglass-outline", role: "info" },
  connected: { icon: "checkmark-circle-outline", role: "success" },
};

const GUIDE_KEYS = [
  "stripeSetupStepBusinessType",
  "stripeSetupStepPersonalDetails",
  "stripeSetupBusinessIndustry",
  "stripeSetupBusinessWebsite",
  "stripeSetupBusinessProduct",
  "stripeSetupStepBankDetails",
] as const;

/**
 * Payout account (docs/mobile-phase-3-plan.md, W-D5): Stripe Connect status,
 * why it matters, and onboarding or management in the in-app browser. When
 * the browser closes the account is synced and the checklist refreshed.
 */
export function PayoutScreen() {
  const t = useTranslations("mobile.payout");
  const tGuide = useTranslations("auth.register.steps.welperPayout");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const status = usePayoutStatus();
  const start = useStartPayoutOnboarding();
  const [refreshing, setRefreshing] = useState(false);

  const state = payoutState(status.data);
  const cta = PAYOUT_CTA[state];
  const visual = STATE_ICON[state];
  const loading = status.isPending;

  async function handleStart() {
    if (start.isPending) return;
    const before = state;
    try {
      const next = await start.mutateAsync({ locale, tint: colors.roles.primary[11] });
      const after = payoutState(next);
      if (after === "connected" && before !== "connected") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        toast.show({ message: t("connectedToast"), tone: "success", icon: "checkmark-circle" });
      } else if (after !== before) {
        toast.show({ message: t("updatedToast"), tone: "info" });
      }
    } catch (error) {
      if (handleGuard(error)) return;
      toast.show({ message: errorMessage(error, t("linkFailed")), tone: "danger" });
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await status.refetch();
    setRefreshing(false);
  }

  return (
    <Screen
      header={
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        </View>
      }
      footer={
        <BottomBar summary={start.isPending ? t("working") : undefined}>
          <Button onPress={() => void handleStart()} loading={start.isPending} disabled={loading}>
            {t(`cta.${cta}`)}
          </Button>
        </BottomBar>
      }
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
        <Text color="muted">{t("why")}</Text>
      </View>

      {loading ? (
        <Card size="4" style={styles.hero}>
          <Skeleton width={48} height={48} radius="full" />
          <SkeletonText lines={3} lastLineWidth="60%" />
        </Card>
      ) : status.isError && !status.data ? (
        <View style={styles.error}>
          <Callout tone="danger">{t("loadError")}</Callout>
          <Button variant="soft" onPress={() => void status.refetch()}>
            {t("retry")}
          </Button>
        </View>
      ) : (
        <Card size="4" style={styles.hero} accessible accessibilityRole="summary">
          <View style={styles.heroTop}>
            <View style={[styles.heroIcon, { backgroundColor: colors.roles[visual.role][3] }]}>
              <Icon name={visual.icon} size={28} color={colors.roles[visual.role][11]} />
            </View>
            <Badge tone={PAYOUT_TONE[state]}>{t(`state.${state}.label`)}</Badge>
          </View>
          <Heading size="5">{t(`state.${state}.title`)}</Heading>
          <Text color="muted">{t(`state.${state}.message`)}</Text>
        </Card>
      )}

      {!loading && state === "connected" ? <PayoutOverviewCard bankAccount={status.data?.bankAccount} /> : null}

      {status.data?.hasAccount ? (
        <Card style={styles.details}>
          <Text size="2" weight="medium" color="muted" accessibilityRole="header">
            {t("details.title")}
          </Text>
          <Stat
            layout="inline"
            label={t("details.charges")}
            value={status.data.chargesEnabled ? t("details.ready") : t("details.notYet")}
            valueColor={status.data.chargesEnabled ? "success" : "muted"}
          />
          <Stat
            layout="inline"
            label={t("details.payouts")}
            value={status.data.payoutsEnabled ? t("details.ready") : t("details.notYet")}
            valueColor={status.data.payoutsEnabled ? "success" : "muted"}
          />
          <Stat
            layout="inline"
            label={t("details.submitted")}
            value={status.data.detailsSubmitted ? t("details.ready") : t("details.notYet")}
            valueColor={status.data.detailsSubmitted ? "success" : "muted"}
          />
        </Card>
      ) : null}

      {!loading && state !== "connected" ? (
        <Card style={styles.guide}>
          <Text weight="medium" accessibilityRole="header">
            {t("guideTitle")}
          </Text>
          {GUIDE_KEYS.map((key) => (
            <View key={key} style={styles.bullet}>
              <Text color="muted" aria-hidden>
                •
              </Text>
              <Text size="2" style={styles.flex}>
                {tGuide(key)}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {!loading && state === "connected" ? (
        <Button variant="soft" onPress={() => router.push("/account/earnings" as Href)}>
          {t("earnings.entry")}
        </Button>
      ) : null}

      <Text size="2" color="muted">
        {t("browserNote")}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  titles: { gap: SPACE["2"] },
  hero: { gap: SPACE["3"] },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  error: { gap: SPACE["3"] },
  details: { gap: SPACE["3"] },
  guide: { gap: SPACE["2"] },
  bullet: { flexDirection: "row", gap: SPACE["2"] },
  flex: { flex: 1 },
});
