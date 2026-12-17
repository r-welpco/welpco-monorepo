import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Icon, LIST_ICON_INSET, ListItem, ListSection, SkeletonListItem, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

export interface ReadinessSectionProps {
  loading: boolean;
  /** One-line home address, or null when missing. */
  addressLine: string | null;
  /** "Visa •••• 4242", or null when there's no default card. */
  cardLine: string | null;
  /** Cards exist but none is the default. */
  needsDefaultCard: boolean;
  addingCard: boolean;
  /** Error to show on a row after a failed request (address or card). */
  addressError?: string | null;
  cardError?: string | null;
  retryAddress?: () => void;
  retryCard?: () => void;
  onAddress: () => void;
  onCard: () => void;
}

function Status({ ready, label }: { ready: boolean; label: string }) {
  return ready ? (
    <Icon name="checkmark-circle" size={22} color="success" accessibilityLabel={label} />
  ) : null;
}

/**
 * The booking readiness gate as two rows (home address, default card).
 * The request button stays disabled until both are ready.
 */
export function ReadinessSection({
  loading,
  addressLine,
  cardLine,
  needsDefaultCard,
  addingCard,
  addressError,
  cardError,
  retryAddress,
  retryCard,
  onAddress,
  onCard,
}: ReadinessSectionProps) {
  const t = useTranslations("mobile.booking.review");
  const { colors } = useTheme();

  if (loading) {
    return (
      <ListSection header={t("readinessTitle")}>
        <SkeletonListItem />
        <SkeletonListItem />
      </ListSection>
    );
  }

  const action = (label: string) => (
    <Text weight="medium" color="primary">
      {label}
    </Text>
  );

  return (
    <View style={styles.wrap}>
      <ListSection header={t("readinessTitle")} separatorInset={LIST_ICON_INSET}>
        <ListItem
          icon="home"
          iconColor={addressLine ? "success" : "warning"}
          title={t("addressRow")}
          subtitleLines={0}
          subtitle={retryAddress ? t("checkFailed") : addressError ?? addressLine ?? t("addressMissing")}
          trailing={retryAddress ? action(t("retry")) : addressLine ? <Status ready label={t("ready")} /> : action(t("addressAction"))}
          chevron={!!addressLine}
          onPress={retryAddress ?? onAddress}
          accessibilityHint={retryAddress ? t("retry") : t("addressChangeHint")}
          accessibilityLabel={[t("addressRow"), retryAddress ? t("retry") : addressLine ?? t("notReady"), addressError].filter(Boolean).join(", ")}
        />
        <ListItem
          icon="card"
          iconColor={cardLine ? "success" : "warning"}
          title={t("paymentRow")}
          subtitle={retryCard ? t("checkFailed") : cardError ?? cardLine ?? (needsDefaultCard ? t("paymentNoDefault") : t("paymentMissing"))}
          trailing={
            retryCard ? action(t("retry")) : addingCard ? (
              <ActivityIndicator color={colors.roles.primary[11]} accessibilityLabel={t("paymentAdding")} />
            ) : cardLine ? (
              <Status ready label={t("ready")} />
            ) : (
              action(needsDefaultCard ? t("paymentChoose") : t("paymentAction"))
            )
          }
          chevron={!!cardLine}
          disabled={addingCard}
          onPress={retryCard ?? onCard}
          accessibilityLabel={[t("paymentRow"), retryCard ? t("retry") : cardLine ?? t("notReady"), cardError].filter(Boolean).join(", ")}
        />
      </ListSection>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACE["2"] },
});
