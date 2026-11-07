import { describe, expect, it } from "vitest";
import {
  formatPublicWelperDisplayName,
  maskCustomerWelperName,
  publicWelperDisplayName,
} from "./display-name";

describe("formatPublicWelperDisplayName", () => {
  it("uses first name + last initial", () => {
    expect(formatPublicWelperDisplayName(" Jane ", "doe")).toBe("Jane D.");
    expect(formatPublicWelperDisplayName("Jane", null)).toBe("Jane");
    expect(formatPublicWelperDisplayName(null, "doe")).toBe("D.");
    expect(formatPublicWelperDisplayName("", "  ")).toBe("Welper");
    expect(formatPublicWelperDisplayName(undefined, undefined, "Pro")).toBe("Pro");
  });
});

describe("publicWelperDisplayName", () => {
  it("prefers the API display name", () => {
    expect(publicWelperDisplayName({ displayName: " Jane D. ", firstName: "X", lastName: "Y" })).toBe("Jane D.");
    expect(publicWelperDisplayName({ displayName: "", firstName: "Jane", lastName: "Doe" })).toBe("Jane D.");
    expect(publicWelperDisplayName(null)).toBe("Welper");
    expect(publicWelperDisplayName(undefined, "Helper")).toBe("Helper");
  });
});

describe("maskCustomerWelperName", () => {
  it("masks full names and is idempotent", () => {
    expect(maskCustomerWelperName("Jane Mary Doe")).toBe("Jane D.");
    expect(maskCustomerWelperName("Jane D.")).toBe("Jane D.");
    expect(maskCustomerWelperName("Jane")).toBe("Jane");
    expect(maskCustomerWelperName("  ")).toBe("Welper");
    expect(maskCustomerWelperName(null, "Pro")).toBe("Pro");
  });
});
