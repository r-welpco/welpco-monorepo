import { parseAppLink } from "@welpco/domain";
import { encodeTarget } from "@/links/targets";

/**
 * Incoming links (universal links, app links, the custom scheme): web paths
 * the app handles go through `/open`, which signs in first if needed and
 * picks the right side of the app (docs/mobile-phase-4-plan.md, P-D6).
 * App paths (and Stripe's `stripe-redirect`) pass through unchanged.
 *
 * The link that launches the app is handled by `useLaunchLink` instead: it
 * arrives before the session is restored (and Expo Go doesn't pass it here
 * at all), so this only lands it on the entry point.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  try {
    const target = parseAppLink(path);
    if (target) return initial ? "/" : `/open?target=${encodeURIComponent(encodeTarget(target))}`;
  } catch {
    // Fall through: let the router handle (or not-found) the raw path.
  }
  return path;
}
