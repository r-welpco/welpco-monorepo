"use client";

import { useEffect, useRef } from "react";

/** Statuses in which the other person (or the system) can still move the booking. */
const LIVE_STATUSES = new Set(["pending", "accepted", "in_progress", "completed"]);

const REFRESH_MS = 20_000;

/**
 * Re-runs `refetch` about every 20 seconds while the booking can still change
 * and the tab is visible, so the page follows the other person's actions
 * without a manual reload. `paused` holds it back (for example while a dialog
 * is open).
 */
export function useBookingAutoRefresh(
  status: string | undefined,
  refetch: () => unknown,
  paused = false,
): void {
  const refetchRef = useRef(refetch);
  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  const live = !!status && LIVE_STATUSES.has(status) && !paused;
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refetchRef.current();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [live]);
}
