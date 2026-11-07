import type { SavedPaymentMethod } from "@welpco/api-client/services/payment-service";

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

/** "04/28", or null when the card has no expiry. */
export function cardExpiry(card: Pick<SavedPaymentMethod, "expMonth" | "expYear">): string | null {
  if (!card.expMonth || !card.expYear) return null;
  return `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear % 100).padStart(2, "0")}`;
}

/** A card is valid through the last day of its expiry month. */
export function isCardExpired(card: Pick<SavedPaymentMethod, "expMonth" | "expYear">, now = new Date()): boolean {
  if (!card.expMonth || !card.expYear) return false;
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return card.expYear < year || (card.expYear === year && card.expMonth < month);
}

/** The card the BFF charges: the default, or none (a booking needs a default card). */
export function defaultCard(cards: readonly SavedPaymentMethod[] | null | undefined): SavedPaymentMethod | null {
  return cards?.find((c) => c.isDefault) ?? null;
}

/** Default first, then the order the BFF returned. */
export function sortCards(cards: readonly SavedPaymentMethod[]): SavedPaymentMethod[] {
  return [...cards].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}
