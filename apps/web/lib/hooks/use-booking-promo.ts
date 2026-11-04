"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ApiClientError } from "@/lib/api/client";
import { validatePromo } from "@/lib/services/promo-service";
import { useAuthStore } from "@/stores/authStore";

export function useBookingPromo(offeringId?: string, durationMinutes?: number) {
  const t = useTranslations("dashboard.promo");
  const customerId = useAuthStore((state) => state.user?.id);
  const [code, setCode] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const duration =
    durationMinutes && durationMinutes >= 60 && durationMinutes <= 720
      ? durationMinutes
      : undefined;
  const query = useQuery({
    queryKey: ["promo-preview", customerId, checked, offeringId, duration],
    queryFn: () => validatePromo(checked!, offeringId!, duration),
    enabled: !!checked && !!offeringId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const failure = submitError ?? query.error;
  const errorKey =
    failure instanceof ApiClientError &&
    failure.code &&
    t.has(`errors.${failure.code}`)
      ? `errors.${failure.code}`
      : "errors.PROMO_INVALID";
  const active =
    checked && !failure && !query.isFetching && offeringId
      ? query.data
      : undefined;
  return {
    code,
    active,
    pending: !!checked && !!offeringId && (query.isFetching || query.isPending),
    canSubmit: !checked || !!active,
    error: failure ? t(errorKey) : undefined,
    setCode(value: string) {
      setCode(value);
      setChecked(null);
      setSubmitError(null);
    },
    remove() {
      setCode("");
      setChecked(null);
      setSubmitError(null);
    },
    apply() {
      setSubmitError(null);
      const next = code.trim().toUpperCase();
      if (next === checked) void query.refetch();
      else setChecked(next);
    },
    reject(error: Error) {
      setSubmitError(error);
    },
  };
}
