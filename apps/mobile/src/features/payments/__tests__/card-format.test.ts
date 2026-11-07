import type { SavedPaymentMethod } from "@welpco/api-client/services/payment-service";
import { cardBrandName, cardExpiry, defaultCard, isCardExpired, sortCards } from "../card-format";

const card = (id: string, extra: Partial<SavedPaymentMethod> = {}): SavedPaymentMethod => ({
  id,
  brand: "visa",
  last4: "4242",
  expMonth: 4,
  expYear: 2028,
  isDefault: false,
  ...extra,
});

describe("card format", () => {
  it("names brands", () => {
    expect(cardBrandName("visa", "Card")).toBe("Visa");
    expect(cardBrandName("amex", "Card")).toBe("American Express");
    expect(cardBrandName("newbrand", "Card")).toBe("Newbrand");
    expect(cardBrandName(undefined, "Carte")).toBe("Carte");
    expect(cardBrandName("unknown", "Card")).toBe("Card");
  });

  it("formats and checks expiry (valid through the end of the month)", () => {
    expect(cardExpiry(card("a"))).toBe("04/28");
    expect(cardExpiry(card("a", { expMonth: null }))).toBeNull();
    const nov2026 = new Date(2026, 10, 15);
    expect(isCardExpired(card("a", { expMonth: 11, expYear: 2026 }), nov2026)).toBe(false);
    expect(isCardExpired(card("a", { expMonth: 10, expYear: 2026 }), nov2026)).toBe(true);
    expect(isCardExpired(card("a", { expMonth: 1, expYear: 2025 }), nov2026)).toBe(true);
    expect(isCardExpired(card("a", { expYear: null }), nov2026)).toBe(false);
  });

  it("finds the default card and lists it first", () => {
    const cards = [card("a"), card("b", { isDefault: true }), card("c")];
    expect(defaultCard(cards)?.id).toBe("b");
    expect(defaultCard([card("a")])).toBeNull();
    expect(sortCards(cards).map((c) => c.id)).toEqual(["b", "a", "c"]);
  });
});
