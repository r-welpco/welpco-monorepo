import { StyleSheet, View } from "react-native";
import { Button, Callout, SPACE, TextField } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import type { BookingPromo } from "../use-booking-promo";

export interface PromoFieldProps {
  promo: BookingPromo;
  disabled?: boolean;
  /** Shown when the customer tried to request with a typed but unapplied code. */
  unappliedError?: boolean;
}

/** Promo code: type, apply, see what it does to the estimate, or remove it. */
export function PromoField({ promo, disabled, unappliedError }: PromoFieldProps) {
  const t = useTranslations("mobile.booking.review");
  const tp = useTranslations("dashboard.promo");
  const active = promo.active;

  if (active) {
    return (
      <View style={styles.active}>
        <Callout tone="success" title={t("promoTitle")}>
          {tp("active", { code: active.code, percentage: active.percentage })}
        </Callout>
        <Button variant="ghost" color="neutral" size="2" onPress={promo.remove} disabled={disabled} style={styles.remove}>
          {t("promoRemove")}
        </Button>
      </View>
    );
  }

  return (
    <TextField
      label={t("promoTitle")}
      value={promo.code}
      onChangeText={promo.setCode}
      placeholder={tp("placeholder")}
      autoCapitalize="characters"
      autoCorrect={false}
      autoComplete="off"
      returnKeyType="done"
      onSubmitEditing={promo.apply}
      editable={!disabled}
      helper={tp("holdNote")}
      error={promo.error ?? (unappliedError && promo.unapplied ? t("promoUnapplied") : null)}
      trailing={
        promo.code.trim() ? (
          <Button
            variant="ghost"
            size="2"
            onPress={promo.apply}
            loading={promo.pending}
            disabled={disabled}
            accessibilityLabel={tp("apply")}
          >
            {t("promoApply")}
          </Button>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  active: { gap: SPACE["1"] },
  remove: { alignSelf: "flex-start" },
});
