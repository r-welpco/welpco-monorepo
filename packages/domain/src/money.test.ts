import { describe, expect, it } from "vitest";
import { cadLocale, formatCad, formatCadFromCents } from "./money";

/** Intl uses no-break spaces in fr-CA; compare with plain spaces. */
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("formatCad", () => {
  it("matches the web Intl formatting", () => {
    const webFormat = (amount: number, locale: string) =>
      new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", { style: "currency", currency: "CAD" }).format(amount);
    for (const amount of [0, 12.5, 1234.567]) {
      expect(formatCad(amount, "en")).toBe(webFormat(amount, "en"));
      expect(formatCad(amount, "fr")).toBe(webFormat(amount, "fr"));
    }
  });

  it("formats en-CA and fr-CA", () => {
    expect(formatCad(1234.5, "en")).toBe("$1,234.50");
    expect(plain(formatCad(1234.5, "fr"))).toBe("1 234,50 $");
  });

  it("treats fr-* locales as French and defaults to English", () => {
    expect(cadLocale("fr-CA")).toBe("fr-CA");
    expect(cadLocale("FR")).toBe("fr-CA");
    expect(cadLocale("en-US")).toBe("en-CA");
    expect(formatCad(5)).toBe("$5.00");
  });
});

describe("formatCadFromCents", () => {
  it("divides by 100", () => {
    expect(formatCadFromCents(1250, "en")).toBe("$12.50");
    expect(plain(formatCadFromCents(99, "fr"))).toBe("0,99 $");
  });
});
