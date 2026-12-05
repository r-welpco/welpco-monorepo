"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { Tone } from "@/components/next/ui";

/**
 * One plain-language vocabulary for booking statuses across the redesigned
 * screens. Several backend statuses share one wording on purpose.
 */
const STATUS_KEY: Record<string, string> = {
  accepted: "confirmed",
  in_progress: "inProgress",
  completed: "completed",
  payment_released: "completed",
  disputed: "problem",
  no_show: "noShow",
  cancelled: "cancelled",
  declined: "declined",
};

const STATUS_TONE: Record<string, Tone> = {
  pending: "amber",
  accepted: "green",
  in_progress: "green",
  payment_released: "gray",
  completed: "gray",
  cancelled: "gray",
  declined: "gray",
  disputed: "red",
  no_show: "red",
};

export function bookingStatusTone(status: string): Tone {
  return STATUS_TONE[status] ?? "gray";
}

/** Returns `(status, isWelper) => label`. Unknown statuses fall back to a neutral label. */
export function useBookingStatusText() {
  const t = useTranslations("next.bookings.status");
  return useCallback(
    (status: string, isWelper: boolean): string => {
      if (status === "pending") return t(isWelper ? "pendingWelper" : "pendingCustomer");
      const key = STATUS_KEY[status];
      return key ? t(key) : t("unknown");
    },
    [t],
  );
}
