import { useCallback, type TransitionStartFunction } from "react";

/**
 * These filters are entirely client-side. Read the live URL so a second action
 * (such as submitting a postal code) includes even a still-rendering selection.
 * Next synchronizes useSearchParams and back/forward with the history API.
 */
export function useSearchUpdates(startTransition: TransitionStartFunction) {
  return useCallback((updates: Record<string, string | number | boolean | undefined>) => {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "" || value === false) url.searchParams.delete(key);
      else url.searchParams.set(key, String(value));
    }
    if (url.href === window.location.href) return;
    startTransition(() => window.history.pushState(null, "", url.href));
  }, [startTransition]);
}
