const BRAND_NAMES: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  american_express: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  diners_club: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
  interac: "Interac",
  cartes_bancaires: "Cartes Bancaires",
};

/** Stripe brand id ("visa", "amex") → display name; `fallback` when unknown or missing. */
export function cardBrandName(brand: string | null | undefined, fallback: string): string {
  const key = brand?.trim().toLowerCase();
  if (!key || key === "unknown") return fallback;
  return BRAND_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

/** "04/27" from a card's expiry, or null when the card has none on record. */
export function cardExpiry(month?: number | null, year?: number | null): string | null {
  if (!month || !year) return null;
  return `${String(month).padStart(2, "0")}/${String(year).slice(-2)}`;
}
