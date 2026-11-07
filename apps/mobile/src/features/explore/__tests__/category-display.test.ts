import fr from "@/i18n/messages/web/fr.json";
import { categoryIcon, localizeCategoryLabel, localizeCategoryName } from "../category-display";

const map = fr.auth.register.categoryNames as Record<string, string>;

describe("category localization (port of web category-display-name)", () => {
  it("keeps English names in English", () => {
    expect(localizeCategoryName("Pet Care", "en", map)).toBe("Pet Care");
  });

  it("translates known names in French", () => {
    expect(localizeCategoryName("Pet Care", "fr", map)).toBe("Soins aux animaux");
    expect(localizeCategoryName("Snow Removal", "fr", map)).toBe("Déneigement");
  });

  it("falls back to the English name when there is no translation", () => {
    expect(localizeCategoryName("Underwater Basket Weaving", "fr", map)).toBe("Underwater Basket Weaving");
  });

  it("localizes each side of a composite 'Parent · Sub' label", () => {
    expect(localizeCategoryLabel("Pet Care · Dog Walks", "fr", map)).toBe("Soins aux animaux · Promenades de chiens");
    expect(localizeCategoryLabel("Care · Babysitter", "en", map)).toBe("Care · Babysitter");
  });
});

describe("categoryIcon", () => {
  it("maps top-level categories by keyword", () => {
    expect(categoryIcon("Pet Care")).toBe("paw-outline");
    expect(categoryIcon("Learning & Lessons")).toBe("school-outline");
    expect(categoryIcon("Exterior Maintenance")).toBe("leaf-outline");
    expect(categoryIcon("Home Cleaning")).toBe("water-outline");
    expect(categoryIcon("Care")).toBe("heart-outline");
  });

  it("falls back to a generic glyph", () => {
    expect(categoryIcon("Something new")).toBe("grid-outline");
  });
});
