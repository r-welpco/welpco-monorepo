import type { Href } from "expo-router";
import { useRouter } from "expo-router";
import { Banner } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import type { RespondNotice } from "./use-respond";

/** Payout setup route (built alongside, Phase 3 W-D5). */
export const PAYOUT_ROUTE = "/account/payout" as Href;

/** What to do after an accept that didn't go through: set up payouts, wait on the customer's card, or a clash. */
export function RespondNoticeBanner({ notice, onDismiss }: { notice: RespondNotice | null; onDismiss: () => void }) {
  const t = useTranslations("mobile.jobs.respond");
  const tWeb = useTranslations("dashboard.bookings");
  const router = useRouter();
  if (!notice) return null;
  switch (notice.kind) {
    case "payout":
      return (
        <Banner
          tone="warning"
          icon="wallet-outline"
          title={t("payoutTitle")}
          message={tWeb("payoutRequired")}
          actionLabel={tWeb("payoutRequiredCta")}
          onAction={() => router.push(PAYOUT_ROUTE)}
          onDismiss={onDismiss}
          dismissLabel={t("dismiss")}
        />
      );
    case "customerCard":
      return (
        <Banner
          tone="info"
          icon="card-outline"
          title={t("cardTitle")}
          message={t("cardMessage")}
          onDismiss={onDismiss}
          dismissLabel={t("dismiss")}
        />
      );
    case "conflict":
      return (
        <Banner
          tone="warning"
          icon="calendar-outline"
          title={t("conflictTitle")}
          message={t("conflictMessage")}
          onDismiss={onDismiss}
          dismissLabel={t("dismiss")}
        />
      );
  }
}
