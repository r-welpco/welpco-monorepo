"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Btn, Callout, Input } from "@/components/next/ui";
import type { useBookingPromo } from "@/lib/hooks/use-booking-promo";

/**
 * Promo code entry for the booking form. Presentation only: every rule
 * (validation, preview, errors) stays in `useBookingPromo`. Mirrors the
 * behaviour of `CustomerPromoCard` / `PromoCodeInput` from the classic screen.
 * Rendered inside the summary card, under the "Have a promo code?" toggle.
 */
export function PromoSection({
  promo,
  disabled,
  id,
  hidden,
}: {
  promo: ReturnType<typeof useBookingPromo>;
  disabled: boolean;
  id: string;
  hidden: boolean;
}) {
  const t = useTranslations("dashboard.promo");
  const tNext = useTranslations("next.bookingNew");
  const inputId = useId();
  const descriptionId = `${inputId}-description`;
  const loading = promo.pending;

  return (
    <div id={id} hidden={hidden} className="nx-bn-panel">
      <p id={descriptionId} className="nx-bn-note">
        {disabled ? t("pickService") : tNext("promoNote")}
      </p>

      {promo.error ? (
        <Callout tone="red" role="alert">
          {promo.error}
        </Callout>
      ) : null}

      {promo.active ? (
        <Callout tone="green" role="status">
          {t("active", {
            code: promo.active.code,
            percentage: promo.active.percentage,
          })}
        </Callout>
      ) : null}

      <form
        className="nx-bn-promo-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!promo.code.trim() || loading) return;
          promo.apply();
        }}
      >
        <label htmlFor={inputId} className="nx-sr">
          {t("inputLabel")}
        </label>
        <Input
          id={inputId}
          type="text"
          value={promo.code}
          placeholder={t("placeholder")}
          maxLength={32}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={loading || disabled}
          aria-describedby={descriptionId}
          onChange={(event) => promo.setCode(event.currentTarget.value.toUpperCase())}
        />
        <Btn
          type="submit"
          variant="secondary"
          disabled={loading || disabled || !promo.code.trim()}
        >
          {loading ? t("applying") : t("apply")}
        </Btn>
      </form>

      {promo.code ? (
        <Btn variant="tint" size="sm" onClick={promo.remove} disabled={disabled}>
          {t("remove")}
        </Btn>
      ) : null}
    </div>
  );
}
