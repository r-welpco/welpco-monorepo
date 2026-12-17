import { StyleSheet, View } from "react-native";
import type { PublicServiceOffering } from "@welpco/api-client";
import { formatCad, formatOfferingCategoryLabel } from "@welpco/domain";
import { Button, Card, SPACE, Text } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";
import { useCategoryDisplayName } from "@/features/explore/category-display";

export interface OfferingCardProps {
  offering: PublicServiceOffering;
  onBook: (offeringId: string, typeId?: string) => void;
}

/** One service: what, at what customer rate, with how much experience, and a Book button. */
export function OfferingCard({ offering, onBook }: OfferingCardProps) {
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
        <Text size="5" weight="semibold" color="primary" style={styles.tabular}>
          {price}
        </Text>
      </View>
      {offering.serviceDescription?.trim() ? <Text>{offering.serviceDescription.trim()}</Text> : null}
      {offering.subcategories && offering.subcategories.length > 1 ? (
        <View style={styles.choices}>
          <Text size="2" weight="semibold">{tp("chooseService")}</Text>
          {offering.subcategories.map((type) => (
            <Button key={type.id} variant="soft" onPress={() => onBook(offering.id, type.id)}>
              {t("bookService", { service: categoryName(type.name) })}
            </Button>
          ))}
        </View>
      ) : (
      <Button
        variant="soft"
        onPress={() => onBook(offering.id, offering.subcategories?.[0]?.id)}
        accessibilityLabel={t("bookService", { service: label })}
      >
        {tp("book")}
      </Button>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  choices: { gap: SPACE["2"] },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: SPACE["2"] },
  flex: { flexGrow: 1, flexBasis: 140, gap: 2 },
  tabular: { fontVariant: ["tabular-nums"] },
});
