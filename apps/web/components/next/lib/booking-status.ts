"use client";

import { bookingStatusKey, bookingStatusTone as statusTone, type BookingStatusTone } from "@welpco/domain";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { Tone } from "@/components/next/ui";

const tones: Record<BookingStatusTone, Tone> = {
  neutral: "gray",
  info: "green",
  success: "green",
  warning: "amber",
  danger: "red",
};

export function bookingStatusTone(status: string): Tone {
  return tones[statusTone(status)];
}

/** Returns `(status, isWelper) => label`. Unknown statuses fall back to a neutral label. */
export function useBookingStatusText() {
  const t = useTranslations("next.bookings.status");
  return useCallback(
    (status: string, isWelper: boolean, source?: string | null) =>
      source === "request_expired" ? t("expired") : t(bookingStatusKey(status, isWelper)),
    [t],
  );
}
