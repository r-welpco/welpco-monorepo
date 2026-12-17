import { CANADIAN_POSTAL_CODE_REGEX } from "@welpco/validation";

/** "h2x1y4", "H2X-1Y4" → "H2X 1Y4". Null when it is not a Canadian postal code. */
export function normalizePostalCode(input: string | null | undefined): string | null {
  const compact = (input ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
  if (!CANADIAN_POSTAL_CODE_REGEX.test(compact)) return null;
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

/** Only the public search terms and postal area belong in the draft. */
export function jobFromSearch(query?: string, area?: string) {
  const params = new URLSearchParams();
  const title = query?.trim().slice(0, 200);
  const postal = normalizePostalCode(area);
  if (title) params.set("q", title);
  if (postal) params.set("postalCode", postal);
  return "/dashboard/marketplace/new" + (params.size ? "?" + params.toString() : "");
}
