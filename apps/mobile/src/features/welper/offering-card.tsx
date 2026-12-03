import { StyleSheet, View } from "react-native";
import type { PublicServiceOffering } from "@welpco/api-client";
import { formatCad, formatOfferingCategoryLabel } from "@welpco/domain";
import { Button, Card, SPACE, Text } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { useCategoryDisplayName } from "@/features/explore/category-display";

export interface OfferingCardProps {
  offering: PublicServiceOffering;
  onBook: (offeringId: string) => void;
  /** Solid button when this is the only offering; soft when several compete. */
  primary?: boolean;
}

/** One service: what, at what customer rate, with how much experience, and a Book button. */
export function OfferingCard({ offering, onBook, primary = false }: OfferingCardProps) {
  const t = useTranslations("mobile.welper");
  const tp = useTranslations("publicWelperProfile");
  const td = useTranslations("dashboard.search.profileDialog");
  const locale = useLocale();
  const categoryName = useCategoryDisplayName();
  const label = formatOfferingCategoryLabel(offering, categoryName);
  const price = t("perHour", { price: formatCad(offering.hourlyRate, locale) });
  const experience = offering.experienceYears > 0 ? td("experienceYears", { years: offering.experienceYears }) : null;

  return (
    <Card>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text size="4" weight="semibold">
            {label}
          </Text>
          {experience ? (
            <Text size="2" color="muted">
              {experience}
            </Text>
          ) : null}
        </View>
        <Text size="4" weight="semibold" color="primary" style={styles.tabular}>
          {price}
        </Text>
      </View>
      {offering.serviceDescription?.trim() ? <Text size="2">{offering.serviceDescription.trim()}</Text> : null}
      <Button
        variant={primary ? "solid" : "soft"}
        onPress={() => onBook(offering.id)}
        accessibilityLabel={t("bookService", { service: label })}
      >
        {tp("book")}
      </Button>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["3"] },
  flex: { flex: 1, gap: 2 },
  tabular: { fontVariant: ["tabular-nums"] },
});
