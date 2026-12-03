import { StyleSheet, View } from "react-native";
import { formatCad } from "@welpco/domain";
import { Card, Divider, Heading, SPACE, Stat, Text } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { useFormatDuration } from "../copy";
import type { PriceSummary } from "../pricing";

/** Rate, estimated total (with promo), the one-hour card hold, and the tax notes. */
export function PriceSummaryCard({ price }: { price: PriceSummary }) {
  const t = useTranslations("mobile.booking.review");
  const tf = useTranslations("mobile.booking.flow");
  const tn = useTranslations("dashboard.bookingNew");
  const tp = useTranslations("dashboard.promo");
  const locale = useLocale();
  const formatDuration = useFormatDuration();
  const money = (amount: number) => formatCad(amount, locale);

  return (
    <Card style={styles.card}>
      <Heading size="4">{t("priceTitle")}</Heading>
      <Stat layout="inline" label={t("hourlyRate")} value={tf("ratePerHour", { rate: money(price.hourlyRate) })} />
      {price.estimatedSubtotal !== null && price.durationMinutes !== null ? (
        <Stat
          layout="inline"
          label={t("estimatedTotal", { duration: formatDuration(price.durationMinutes) })}
          value={money(price.estimatedSubtotal)}
          emphasis={price.discount === null}
          valueColor={price.discount === null ? "primary" : "default"}
        />
      ) : null}
      {price.discount !== null && price.discountedSubtotal !== null ? (
        <>
          <Stat layout="inline" label={tp("discount")} value={`−${money(price.discount)}`} valueColor="success" />
          <Stat layout="inline" label={tp("discountedSubtotal")} value={money(price.discountedSubtotal)} emphasis valueColor="primary" />
        </>
      ) : null}
      <Divider />
      <Stat layout="inline" label={t("holdLabel")} value={money(price.holdAmount)} />
      <View style={styles.notes}>
        <Text size="1" color="muted">
          {tn("summaryTaxNote")}
        </Text>
        <Text size="1" color="muted">
          {tn("summaryFinalChargeNote")}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACE["3"] },
  notes: { gap: SPACE["1"] },
});
