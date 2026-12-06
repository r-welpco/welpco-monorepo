/**
 * UI version switch: the current dashboard ("classic") and the redesigned one
 * ("next") live side by side. The redesigned screens sit under an internal
 * `/next-ui` prefix and are reached only through a rewrite in `proxy.ts`, so
 * the address bar always shows `/dashboard/...` for both.
 *
 * Mode comes from `NEXT_PUBLIC_UI_V2`:
 *  - `off`     classic only; the switch is hidden.
 *  - `opt-in`  classic by default; a per-browser cookie turns the new UI on.
 *  - `on`      new UI by default; the cookie can turn it back off.
 * Unset means `opt-in` in development and `off` in production builds.
 *
 * The sign-in area (`app/[locale]/(auth)`) follows the same switch: its layout
 * reads the cookie and mounts the redesigned frame around the shared forms.
 */

export type UiVersion = "classic" | "next";
export type UiVersionMode = "off" | "opt-in" | "on";

export const UI_VERSION_COOKIE = "welpco_ui";
export const UI_NEXT_PREFIX = "/next-ui";
const UI_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function getUiVersionMode(): UiVersionMode {
  const raw = process.env.NEXT_PUBLIC_UI_V2?.trim().toLowerCase();
  if (raw === "off" || raw === "opt-in" || raw === "on") return raw;
  return process.env.NODE_ENV === "production" ? "off" : "opt-in";
}

export function resolveUiVersion(
  cookieValue: string | undefined,
  mode: UiVersionMode = getUiVersionMode(),
): UiVersion {
  if (mode === "off") return "classic";
  if (cookieValue === "next" || cookieValue === "classic") return cookieValue;
  return mode === "on" ? "next" : "classic";
}

/**
 * Dashboard routes that have a redesigned screen. A route missing here keeps
 * rendering the classic screen even when the new UI is on.
 */
const NEXT_UI_ROUTES = [
  "/dashboard",
  "/dashboard/search",
  "/dashboard/bookings",
  "/dashboard/bookings/[id]",
  "/dashboard/booking/new",
  "/dashboard/messages",
  "/dashboard/messages/[bookingId]",
  "/dashboard/notifications",
  "/dashboard/marketplace",
  "/dashboard/marketplace/new",
  "/dashboard/marketplace/[id]",
  "/dashboard/disputes",
  "/dashboard/disputes/[id]",
  "/dashboard/profile",
  "/dashboard/settings",
  "/dashboard/share",
  "/dashboard/guides",
  "/dashboard/earnings",
  "/dashboard/setup/background-check",
  "/dashboard/setup/payout",
] as const;

const NEXT_UI_ROUTE_PATTERNS = NEXT_UI_ROUTES.map(
  (route) =>
    new RegExp(
      `^${route.replace(/\[[^\]]+\]/g, "[^/]+").replace(/\//g, "\\/")}\\/?$`,
    ),
);

export function hasNextUiRoute(pathname: string): boolean {
  return NEXT_UI_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}

/** Internal path to render for a public dashboard path, or null to leave it alone. */
export function nextUiRewritePath(
  pathname: string,
  cookieValue: string | undefined,
): string | null {
  if (resolveUiVersion(cookieValue) !== "next") return null;
  if (!hasNextUiRoute(pathname)) return null;
  return `${UI_NEXT_PREFIX}${pathname}`;
}

/** Public path for a direct hit on the internal prefix, or null when not internal. */
export function publicPathFromInternal(pathname: string): string | null {
  if (pathname !== UI_NEXT_PREFIX && !pathname.startsWith(`${UI_NEXT_PREFIX}/`)) {
    return null;
  }
  const rest = pathname.slice(UI_NEXT_PREFIX.length);
  return rest.startsWith("/dashboard") ? rest : "/dashboard";
}

/** Client only: remember the choice and reload so every layout re-renders. */
export function switchUiVersion(version: UiVersion, destination = "/dashboard") {
  document.cookie = `${UI_VERSION_COOKIE}=${version};path=/;max-age=${UI_COOKIE_MAX_AGE};SameSite=Lax`;
  window.location.assign(destination);
}

export function readUiVersionFromDocument(): UiVersion {
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${UI_VERSION_COOKIE}=([^;]+)`),
  );
  return resolveUiVersion(match?.[1]);
}
