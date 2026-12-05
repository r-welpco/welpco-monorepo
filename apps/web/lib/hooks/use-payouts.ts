"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { hasApiSession } from "@/lib/auth/has-api-session";
import { getWelperEarnings } from "@/lib/services/payout-service";

/** Welper payouts (welper-only endpoint `GET /payment/earnings`). */

export const WELPER_EARNINGS_KEY = ["payment", "earnings"] as const;
export const WELPER_EARNINGS_PAGE_SIZE = 20;

/** Payout totals plus one line per paid job, 20 lines per page. */
export function useWelperEarnings(enabled: boolean = true) {
  const { data: session, status } = useSession();
  const canCallApi = hasApiSession(status, session);
  return useInfiniteQuery({
    queryKey: WELPER_EARNINGS_KEY,
    queryFn: ({ pageParam }) =>
      getWelperEarnings({ page: pageParam, limit: WELPER_EARNINGS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.limit < last.total ? last.page + 1 : undefined,
    enabled: enabled && canCallApi,
    staleTime: 60 * 1000,
  });
}
