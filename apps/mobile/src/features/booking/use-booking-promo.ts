import { useEffect, useRef, useState } from "react";
import { apiErrorCode, isNetworkError } from "@welpco/api-client";
import { MAX_BOOKING_DURATION_MINUTES, MIN_BOOKING_DURATION_MINUTES } from "@welpco/domain";
import { usePromoPreview } from "@/data/booking-create";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { promoErrorKey } from "./submit-errors";

/**
 * Promo code state for the booking flow (port of web's `useBookingPromo`):
 * the customer types a code and applies it; the preview re-validates when
 * the service or duration changes. A submit-time PROMO_* rejection shows
 * here too and blocks the request until the code is re-applied or removed.
 */
export function useBookingPromo(offeringId: string | null, durationMinutes: number | null) {
  const t = useTranslations("dashboard.promo");
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const [code, setCodeState] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const duration =
    durationMinutes !== null &&
    durationMinutes >= MIN_BOOKING_DURATION_MINUTES &&
    durationMinutes <= MAX_BOOKING_DURATION_MINUTES
      ? durationMinutes
      : undefined;
  const query = usePromoPreview(checked, offeringId, duration);

  // Verify-email prompt once per failed attempt, not on every render.
  const guarded = useRef<unknown>(null);
  useEffect(() => {
    if (query.error && guarded.current !== query.error) {
      guarded.current = query.error;
      handleGuard(query.error);
    }
  }, [handleGuard, query.error]);

  const failure = submitError ?? query.error;
  let error: string | undefined;
  if (failure) {
    error = isNetworkError(failure)
      ? errorMessage(failure, t("errors.PROMO_INVALID"))
      : t(promoErrorKey(apiErrorCode(failure), (k) => t.has(k as never)) as "errors.PROMO_INVALID");
  }
  const active = checked && !failure && !query.isFetching && offeringId ? query.data : undefined;

  return {
    code,
    /** The validated promo (with server-side estimate), when one applies. */
    active,
    pending: !!checked && !!offeringId && query.isFetching,
    /** False while a typed-and-applied code isn't confirmed. */
    canSubmit: !checked || !!active,
    /** A code is typed but not applied yet. */
    unapplied: code.trim() !== "" && code.trim().toUpperCase() !== checked,
    error,
    setCode(value: string) {
      setCodeState(value);
      setChecked(null);
      setSubmitError(null);
    },
    remove() {
      setCodeState("");
      setChecked(null);
      setSubmitError(null);
    },
    apply() {
      setSubmitError(null);
      const next = code.trim().toUpperCase();
      if (!next) return;
      setCodeState(next);
      if (next === checked) void query.refetch();
      else setChecked(next);
    },
    /** A PROMO_* error from booking create. */
    reject(rejection: unknown) {
      setSubmitError(rejection);
    },
  };
}

export type BookingPromo = ReturnType<typeof useBookingPromo>;
