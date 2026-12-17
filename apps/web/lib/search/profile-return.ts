"use client";

import { useEffect } from "react";

import { bookingSearch } from "@welpco/domain";

// A single short-lived return point per tab. Shared URLs never include the search itself.
const KEY = "welpco.booking-search";
const searchPath = /^\/(?:fr\/)?(?:dashboard\/)?search(?:\?|$)/;
type Origin = { id: string; path: string; ref?: string; created: number };
let origin: Origin | undefined;

export function rememberProfileOrigin(id: string, postalCode?: string | null) {
  const params = new URLSearchParams(location.search);
  if (postalCode && !params.has("postalCode") && !params.has("latitude")) params.set("postalCode", postalCode);
  const path = location.pathname + (params.size ? "?" + params : "");
  origin = { id, path: location.pathname + location.search, created: Date.now() };
  if (!searchPath.test(path)) return;
  origin.ref = crypto.randomUUID?.() ?? Date.now().toString(36);
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...origin, path }));
  } catch {
    // Storage can be unavailable in private browsing. Keep the in-memory route.
    origin.path = path;
  }
  return origin.ref;
}

export function profileSearchRef(id: string) {
  return origin?.id === id ? origin.ref : undefined;
}

export function bookingOrigin(id?: string, ref?: string) {
  if (!id || !ref || typeof window === "undefined") return;
  let saved = origin;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw) as Origin;
  } catch {
    // Use the current navigation if there is no readable session storage.
  }
  if (!saved || saved.id !== id || saved.ref !== ref || !searchPath.test(saved.path) ||
      !Number.isFinite(saved.created) || Date.now() - saved.created > 60 * 60 * 1000) return;
  const params = new URL(saved.path, location.origin).searchParams;
  const search = bookingSearch(Object.fromEntries(params));
  // After sign-in the public search route redirects to the dashboard.
  const path = saved.path.replace(/^\/(?:fr\/)?(?:dashboard\/)?search/, "/dashboard/search");
  return { ...saved, path, search };
}

export function restoreBookingOrigin(saved: Origin) {
  origin = saved;
}

export function hasProfileOrigin(id: string) {
  return origin?.id === id;
}

/** Wait for the result to mount, including when the list has to refetch. */
export function useRestoreProfileCard(id: string) {
  useEffect(() => {
    if (origin?.id !== id || origin.path !== location.pathname + location.search) return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById("provider-" + id);
      if (!card) return;
      const action = card instanceof HTMLAnchorElement ? card : card.querySelector<HTMLElement>("a, [data-view-profile]");
      action?.focus({ preventScroll: true });
      card.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      origin = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [id]);
}
