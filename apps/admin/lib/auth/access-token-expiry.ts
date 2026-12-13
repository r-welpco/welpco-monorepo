/**
 * When the access token stops working, read from its own `exp` claim. The
 * fallback covers a token that cannot be read; the backend's default lifetime is 15 minutes.
 */
export function accessTokenExpiresAt(accessToken: string | undefined): number {
  const fallback = Date.now() + 15 * 60 * 1000;
  const segment = accessToken?.split(".")[1];
  if (!segment) return fallback;
  try {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const exp = (JSON.parse(atob(padded)) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : fallback;
  } catch {
    return fallback;
  }
}
