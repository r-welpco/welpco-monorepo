import { createAddressSchema } from "@welpco/validation";
import {
  addressToForm,
  combineStreetAndUnit,
  formatAddressLine,
  formatPostalCode,
  formToAddress,
  splitStreetAndUnit,
} from "../address-form";

const schema = createAddressSchema({
  streetRequired: "street",
  cityRequired: "city",
  provinceRequired: "province",
  postalInvalid: "postal",
});

describe("address form", () => {
  it("formats postal codes as you type", () => {
    expect(formatPostalCode("m5h")).toBe("M5H");
    expect(formatPostalCode("m5h1a")).toBe("M5H 1A");
    expect(formatPostalCode("m5h-1a1")).toBe("M5H 1A1");
    expect(formatPostalCode(" m5h 1a1 extra")).toBe("M5H 1A1");
  });

  it("folds the unit into the street line and back", () => {
    expect(combineStreetAndUnit("123  Main St ", "")).toBe("123 Main St");
    expect(combineStreetAndUnit("123 Main St", "4")).toBe("123 Main St, #4");
    expect(combineStreetAndUnit("123 Main St", "Suite 200")).toBe("123 Main St, Suite 200");
    expect(splitStreetAndUnit("123 Main St, #4")).toEqual({ street: "123 Main St", unit: "4" });
    expect(splitStreetAndUnit("123 Main St, Suite 200")).toEqual({ street: "123 Main St", unit: "Suite 200" });
    expect(splitStreetAndUnit("123 Main St, Toronto")).toEqual({ street: "123 Main St, Toronto", unit: "" });
  });

  it("maps the form to the profile address the BFF validates", () => {
    const address = formToAddress({
      street: "123 Main St",
      unit: "4B",
      city: " Toronto ",
      province: "ON",
      postalCode: "m5h1a1",
    });
    expect(address).toEqual({
      streetAddress: "123 Main St, #4B",
      city: "Toronto",
      stateProvince: "ON",
      zipPostalCode: "M5H 1A1",
      country: "CA",
    });
    expect(schema.safeParse(address).success).toBe(true);
  });

  it("rejects what the BFF would reject", () => {
    const result = schema.safeParse(
      formToAddress({ street: "1 A", unit: "", city: "T", province: "XX", postalCode: "12345" }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message).sort()).toEqual(["city", "postal", "province", "street"]);
  });

  it("prefills the form from the profile", () => {
    expect(
      addressToForm({ streetAddress: "9 Rue Sainte-Catherine, #12", city: "Montréal", stateProvince: "qc", zipPostalCode: "h2x1z4" }),
    ).toEqual({ street: "9 Rue Sainte-Catherine", unit: "12", city: "Montréal", province: "QC", postalCode: "H2X 1Z4" });
    expect(addressToForm({ streetAddress: "1 Main", city: "X", stateProvince: "Texas", zipPostalCode: "" }).province).toBe("");
    expect(addressToForm(null).street).toBe("");
  });

  it("formats a one-line address", () => {
    expect(
      formatAddressLine({ streetAddress: "123 Main St", city: "Toronto", stateProvince: "ON", zipPostalCode: "M5H 1A1" }),
    ).toBe("123 Main St, Toronto ON M5H 1A1");
    expect(formatAddressLine(null)).toBe("");
  });
});
