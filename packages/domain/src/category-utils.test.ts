import { describe, expect, it } from "vitest";
import {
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
