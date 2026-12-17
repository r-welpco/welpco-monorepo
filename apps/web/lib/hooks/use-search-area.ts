"use client";

import { useEffect, useSyncExternalStore } from "react";
import { normalizePostalCode } from "../search/area";

const changed = "welpco:search-area";
function subscribe(refresh: () => void) {
  window.addEventListener(changed, refresh);
  return () => window.removeEventListener(changed, refresh);
}

/** A validated postal code for this tab only. Never persist coordinates or street addresses. */
export function useRememberArea(scope: string | undefined, confirmed?: string | null) {
  const key = scope ? "welpco:area:" + scope : null;
  const postal = normalizePostalCode(confirmed);
  useEffect(() => {
    if (!key || !postal) return;
    try {
      if (sessionStorage.getItem(key) === postal) return;
      sessionStorage.setItem(key, postal);
      window.dispatchEvent(new Event(changed));
    } catch {
      // Storage may be disabled. URL-based searches still work.
    }
  }, [key, postal]);
}

export function useSearchArea(scope: string | undefined) {
  const key = scope ? "welpco:area:" + scope : null;
  return useSyncExternalStore(subscribe, () => {
    try {
      return key ? normalizePostalCode(sessionStorage.getItem(key)) : null;
    } catch {
      return null;
    }
  }, () => null);
}
