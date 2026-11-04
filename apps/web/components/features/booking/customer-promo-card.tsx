"use client";
import { useTranslations } from "next-intl";
import { PromoCodeInput } from "@welpco/ui/platform";
import type { useBookingPromo } from "@/lib/hooks/use-booking-promo";

export function CustomerPromoCard({
  promo,
  disabled,
}: {
  promo: ReturnType<typeof useBookingPromo>;
  disabled: boolean;
}) {
  const t = useTranslations("dashboard.promo");
  return (
    <PromoCodeInput
      code={promo.code}
      onCodeChange={promo.setCode}
      onApply={promo.apply}
      onRemove={promo.code ? promo.remove : undefined}
      loading={promo.pending}
      disabled={disabled}
      error={promo.error}
      successMessage={
        promo.active
          ? t("active", {
              code: promo.active.code,
              percentage: promo.active.percentage,
            })
          : undefined
      }
      labels={{
        title: t("title"),
        description: t(disabled ? "pickService" : "holdNote"),
        placeholder: t("placeholder"),
        inputLabel: t("inputLabel"),
        apply: t("apply"),
        applying: t("applying"),
        remove: t("remove"),
      }}
    />
  );
}
