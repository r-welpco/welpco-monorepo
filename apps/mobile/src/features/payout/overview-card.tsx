import { StyleSheet } from "react-native";
import { formatCadFromCents, parseDateOnly } from "@welpco/domain";
import { Card, SPACE, Stat, Text } from "@welpco/ui-native";
import { useWelperEarnings } from "@/data/welper";
import { useBookingFormat } from "@/features/bookings/use-booking-format";
import { useTranslations } from "@/i18n";
import { bankLine, nextPayout, type PayoutBankAccount } from "./overview";

/** Connected accounts: the next payout, how often payouts go out, and which bank they land in. */
export function PayoutOverviewCard({ bankAccount }: { bankAccount: PayoutBankAccount | null | undefined }) {
  const t = useTranslations("mobile.payout.overview");
  const format = useBookingFormat();
  const earnings = useWelperEarnings();
  const summary = earnings.data?.pages[0]?.summary;

  const next = nextPayout(summary);
  const nextDate = next ? parseDateOnly(next.date) : null;
  const nextValue = !summary
    ? earnings.isError
      ? t("unavailable")
      : "…"
    : next && nextDate
      ? t("nextValue", {
          amount: formatCadFromCents(next.cents, format.locale),
          date: new Intl.DateTimeFormat(format.intlLocale, { weekday: "long", month: "long", day: "numeric" }).format(nextDate),
        })
      : t("none");
  const bank = bankLine(bankAccount);

  return (
    <Card style={styles.card}>
      <Text size="2" weight="medium" color="muted" accessibilityRole="header">
        {t("title")}
      </Text>
      <Stat layout="inline" label={t("nextPayout")} value={nextValue} valueColor={next ? undefined : "muted"} />
      <Stat layout="inline" label={t("schedule")} value={t("everyMonday")} />
      <Stat
        layout="inline"
        label={t("bank")}
        value={t(bank.key, bank.key === "bankUnknown" ? undefined : bank)}
        valueColor={bank.key === "bankUnknown" ? "muted" : undefined}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACE["3"] },
});
