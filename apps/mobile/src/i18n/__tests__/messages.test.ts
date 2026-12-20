import { MESSAGES } from "../index";

// The catalogue checks don't need a device locale.
jest.mock("expo-localization", () => ({ getLocales: () => [] }));

function leafKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    leafKeys(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe("mobile messages", () => {
  it("English and French carry the same keys", () => {
    const en = new Set(leafKeys(MESSAGES.en));
    const fr = new Set(leafKeys(MESSAGES.fr));
    expect([...en].filter((k) => !fr.has(k))).toEqual([]);
    expect([...fr].filter((k) => !en.has(k))).toEqual([]);
  });

  it("has no empty strings", () => {
    for (const locale of ["en", "fr"] as const) {
      const empty = leafKeys(MESSAGES[locale]).filter((key) => {
        const value = key.split(".").reduce<unknown>((node, k) => (node as Record<string, unknown>)?.[k], MESSAGES[locale]);
        return typeof value === "string" && value.trim() === "";
      });
      expect({ locale, empty }).toEqual({ locale, empty: [] });
    }
  });
});
