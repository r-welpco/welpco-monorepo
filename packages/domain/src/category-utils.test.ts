import { describe, expect, it } from "vitest";
import {
  categoryKind,
  matchingOfferings,
  serviceSelection,
  formatOfferingCategoryLabel,
  localizeCategoryOptionLabel,
  localizeCategoryOptions,
  transformCategoriesToOptions,
  validateCategoryId,
} from "./category-utils";

const fr = (name: string) => ({ Cleaning: "Ménage", Windows: "Fenêtres", Moving: "Déménagement" })[name] ?? name;

describe("transformCategoriesToOptions", () => {
  it("lists each root followed by its children", () => {
    expect(
      transformCategoriesToOptions([
        { id: "c1", name: "Windows", parentId: "r1" },
        { id: "r1", name: "Cleaning", parentId: null },
        { id: "r2", name: "Moving" },
      ]),
    ).toEqual([
      { id: "r1", name: "Cleaning" },
      { id: "c1", name: "Cleaning · Windows" },
      { id: "r2", name: "Moving" },
    ]);
  });

  it("handles empty input", () => {
    expect(transformCategoriesToOptions(null)).toEqual([]);
    expect(transformCategoriesToOptions(undefined)).toEqual([]);
  });
});

describe("localizing labels", () => {
  it("localizes flat and composite labels", () => {
    expect(localizeCategoryOptionLabel(fr, "Cleaning")).toBe("Ménage");
    expect(localizeCategoryOptionLabel(fr, "Cleaning · Windows")).toBe("Ménage · Fenêtres");
    expect(localizeCategoryOptions([{ id: "1", name: "Moving" }], fr)).toEqual([{ id: "1", name: "Déménagement" }]);
  });

  it("formats offering labels as subcategory · parent", () => {
    expect(formatOfferingCategoryLabel({ categoryName: "Windows", parentCategoryName: "Cleaning" }, fr)).toBe(
      "Fenêtres · Ménage",
    );
    expect(formatOfferingCategoryLabel({ categoryName: "Moving", parentCategoryName: null }, fr)).toBe("Déménagement");
  });
});

describe("validateCategoryId", () => {
  it("keeps known ids and drops unknown ones", () => {
    expect(validateCategoryId("a", [{ id: "a" }])).toBe("a");
    expect(validateCategoryId("b", [{ id: "a" }])).toBeUndefined();
    expect(validateCategoryId(undefined, [{ id: "a" }])).toBeUndefined();
  });

  it("trusts the id while options are not loaded", () => {
    expect(validateCategoryId("x", undefined)).toBe("x");
    expect(validateCategoryId("x", [])).toBe("x");
  });
});

it("adds the selected service type once across different offering shapes", () => {
  expect(formatOfferingCategoryLabel({ categoryName: "Cleaning" }, fr, "Fenêtres")).toBe("Ménage · Fenêtres");
  expect(formatOfferingCategoryLabel({ categoryName: "Windows", parentCategoryName: "Cleaning" }, fr, "Fenêtres"))
    .toBe("Fenêtres · Ménage");
});

it("labels the chosen type without attributing a sibling service to the booking", () => {
  const offering = {
    categoryName: "Dog Walks", parentCategoryName: "Pet Care",
    subcategories: [{ name: "Dog Walks" }, { name: "Pet Grooming" }],
  };
  expect(formatOfferingCategoryLabel(offering, (s) => s)).toBe("Pet Care");
  expect(formatOfferingCategoryLabel(offering, (s) => s, "Pet Grooming")).toBe("Pet Grooming · Pet Care");
});

it("keeps the category artwork stable from discovery to the booked service", () => {
  expect(categoryKind("Pet Care · Dog Walks")).toBe("pets");
  expect(categoryKind("Care · Home cleaning")).toBe("care");
  expect(categoryKind("Other")).toBe("other");
});

describe("service filters", () => {
  const catalog = [
    { id: "care", name: "Care" },
    { id: "baby", name: "Babysitter", parentId: "care" },
    { id: "elder", name: "Elderly Care", parentId: "care" },
    { id: "home", name: "Home" },
  ];

  it("keeps sibling selections in catalog order and restores the family on the last removal", () => {
    expect(validateCategoryId("baby,elder", catalog)).toBe("baby,elder");
    expect(serviceSelection(catalog, "elder").toggle("baby")).toBe("baby,elder");
    expect(serviceSelection(catalog, "baby,elder").toggle("elder")).toBe("baby");
    expect(serviceSelection(catalog, "baby").toggle("baby")).toBe("care");
    expect(serviceSelection(catalog, "care").scope).toBe("care,baby,elder");
    expect(serviceSelection(catalog, "home").scope).toBe("home");
  });

  it("preserves the bookable type and price without mutating the full profile", () => {
    const shared = { serviceCategoryId: "baby", categoryName: "Babysitter", hourlyRate: 35,
      subcategories: catalog.slice(1, 3) };
    const legacy = { serviceCategoryId: "elder", categoryName: "Elderly Care", hourlyRate: 25 };
    const other = { serviceCategoryId: "care", categoryName: "Care", hourlyRate: 10 };
    const filtered = matchingOfferings([other, shared, legacy], "elder");
    expect(filtered).toEqual([legacy, { ...shared, categoryName: "Elderly Care",
      subcategoryIds: ["elder"], subcategories: [catalog[2]] }]);
    expect(shared.subcategories).toHaveLength(2);
  });
});
