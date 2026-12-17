import { expect, it } from "vitest";
import { serviceLocality } from "./service-area";

it.each([
  [" Montréal ", "CA, QC", "Montréal, QC"],
  ["Ottawa", "CA", "Ottawa"],
  [null, "CA, QC", "QC"],
  ["Vancouver", "—", "Vancouver"],
  ["", "—", ""],
])("formats city %s and region %s", (city, location, expected) => {
  expect(serviceLocality({ city, location })).toBe(expected);
});
