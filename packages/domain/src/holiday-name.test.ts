import { expect, it } from "vitest";
import { holidayName } from "./holiday-name";

it("names holidays in French and leaves unknown and English names alone", () => {
  expect(holidayName("Christmas Day", "fr-CA")).toBe("Noël");
  expect(holidayName("Christmas Day", "en")).toBe("Christmas Day");
  expect(holidayName("Fête nationale du Québec", "fr")).toBe("Fête nationale du Québec");
});
