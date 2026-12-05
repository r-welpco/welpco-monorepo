/**
 * Directions to a job address. A plain Google Maps link: no API key, no
 * embedded map. Phones hand it to their maps app, desktops open the site.
 */
export function directionsUrl(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address.trim())}`;
}

/** Bookings a welper may still have to travel to. */
const TRAVEL_STATUSES = new Set(["pending", "accepted", "in_progress"]);

export function isTravelStatus(status: string | null | undefined): boolean {
  return !!status && TRAVEL_STATUSES.has(status);
}

function pick(record: Record<string, string>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/**
 * "123 Main St, Toronto, ON M5V 2T6" from a booking's address record: street
 * first, as a maps search expects. Booking addresses are free-form records, so
 * this accepts the same key spellings the BFF does. Null when none is present.
 */
export function directionsDestination(
  address: Record<string, string> | null | undefined,
): string | null {
  if (!address) return null;
  const street = pick(address, ["streetAddress", "street", "line1", "line_1"]);
  const city = pick(address, ["city"]);
  const region = pick(address, ["state", "stateProvince", "region", "province"]);
  const postal = pick(address, ["zipCode", "zipPostalCode", "postalCode", "postal_code"]);
  const regionLine = [region, postal].filter(Boolean).join(" ");
  return [street, city, regionLine].filter(Boolean).join(", ") || null;
}
