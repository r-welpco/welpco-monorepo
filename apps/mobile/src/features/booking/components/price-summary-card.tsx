import { StyleSheet, View } from "react-native";
import { formatCad } from "@welpco/domain";
import { Card, Heading, RADIUS, SPACE, Stat, Text, useTheme } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { useFormatDuration } from "../copy";
import type { PriceSummary } from "../pricing";

/** Rate, estimated total (with promo), the one-hour card hold, and the tax notes. */
export function PriceSummaryCard({ price }: { price: PriceSummary }) {
  const t = useTranslations("mobile.booking.review");
  const tf = useTranslations("mobile.booking.flow");
  const tn = useTranslations("dashboard.bookingNew");
  const tp = useTranslations("dashboard.promo");
  const { colors } = useTheme();
  const totalStyle = [styles.total, { backgroundColor: colors.roles.primary[3], borderColor: colors.roles.primary[6] }];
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
          style={price.discount === null ? totalStyle : undefined}
          emphasis={price.discount === null}
          valueColor={price.discount === null ? "primary" : "default"}
        />
      ) : null}
      {price.discount !== null && price.discountedSubtotal !== null ? (
        <>
          <Stat layout="inline" label={tp("discount")} value={`−${money(price.discount)}`} valueColor="success" />
          <Stat
            layout="inline"
            label={tp("discountedSubtotal")}
            value={money(price.discountedSubtotal)}
            style={totalStyle}
            emphasis
            valueColor="primary"
          />
        </>
      ) : null}
      <View style={[styles.notes, { backgroundColor: colors.accentSurface }]}>
        <Stat layout="inline" label={t("holdLabel")} value={money(price.holdAmount)} />
        <Text size="2" color="onAccent">
          {tn("summaryTaxNote")}
        </Text>
        <Text size="2" color="onAccent">
          {tn("summaryFinalChargeNote")}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACE["3"] },
  total: { padding: SPACE["4"], borderRadius: RADIUS.large, borderWidth: 1 },
  notes: { padding: SPACE["3"], gap: SPACE["2"], borderRadius: RADIUS.medium },
});
