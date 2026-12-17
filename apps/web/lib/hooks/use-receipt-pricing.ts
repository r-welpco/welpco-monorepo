"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getServiceReceiptDraft } from "@/lib/services/booking-service";

export function useReceiptPricing(
  bookingId: string,
  checkIn: string,
  checkOut: string,
  enabled: boolean,
) {
  const [times, setTimes] = useState<{
    billingCheckInAt: string;
    billingCheckOutAt: string;
  } | null>(null);
  const start = Date.parse(checkIn),
    end = Date.parse(checkOut);
  const desiredIn = Number.isFinite(start) ? new Date(start).toISOString() : "";
  const desiredOut = Number.isFinite(end) ? new Date(end).toISOString() : "";
  useEffect(() => {
    if (!enabled || !desiredIn || !desiredOut || end <= start) return;
    const timer = setTimeout(
      () =>
        setTimes({
          billingCheckInAt: desiredIn,
          billingCheckOutAt: desiredOut,
        }),
      300,
    );
    return () => clearTimeout(timer);
  }, [enabled, desiredIn, desiredOut, start, end]);
  const query = useQuery({
    queryKey: ["booking", bookingId, "service-receipt-preview", times],
    queryFn: () => getServiceReceiptDraft(bookingId, times!),
    enabled: enabled && !!times,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const current =
    enabled &&
    !!desiredIn &&
    desiredIn === times?.billingCheckInAt &&
    desiredOut === times?.billingCheckOutAt;
  return {
    data: current && !query.isFetching && !query.isError && !query.data?.confirmedReceipt ? query.data : undefined,
    error: current && (query.isError || !!query.data?.confirmedReceipt),
    retry: () => query.refetch(),
  };
}
