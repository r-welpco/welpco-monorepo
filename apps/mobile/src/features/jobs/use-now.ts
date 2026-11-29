import { useEffect, useState } from "react";

/**
 * The current time, re-read every `intervalMs` while `enabled`, and exactly
 * at `until` when given (so a countdown flips the moment it reaches zero).
 */
export function useNow(intervalMs: number, enabled = true, until?: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    if (until != null) {
      const delay = until - Date.now();
      // setTimeout overflows past ~24.8 days; the interval covers that case.
      if (delay > 0 && delay < 2 ** 31 - 1) timeout = setTimeout(() => setNow(Date.now()), delay + 50);
    }
    return () => {
      clearInterval(id);
      if (timeout) clearTimeout(timeout);
    };
  }, [enabled, intervalMs, until]);
  return now;
}

/** `value`, updated only after it has stopped changing for `delayMs`. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}
