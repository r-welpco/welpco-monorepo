import type { Address } from "@welpco/api-client";
import { CANADIAN_PROVINCE_CODES } from "@welpco/validation";

/**
 * Home address form (Canada only). The profile stores one street line, so
 * the optional unit is folded into it; the BFF's address validator wants
 * street, city, a province code and an A1A 1A1 postal code, and
 * `updateCustomerProfile` maps `stateProvince`/`zipPostalCode` to the
 * BFF's `state`/`zipCode`.
 */
export interface AddressFormValues {
  street: string;
  unit: string;
  city: string;
  province: string;
  postalCode: string;
}

export const EMPTY_ADDRESS_FORM: AddressFormValues = {
  street: "",
  unit: "",
  city: "",
  province: "",
  postalCode: "",
};

/** As-you-type postal code: letters and digits only, uppercased, "A1A 1A1". */
export function formatPostalCode(input: string): string {
  const raw = input.replace(/[^0-9a-z]/gi, "").toUpperCase().slice(0, 6);
  return raw.length > 3 ? `${raw.slice(0, 3)} ${raw.slice(3)}` : raw;
}

/** "4" → "#4"; "Apt 4" stays as typed. */
function unitLabel(unit: string): string {
  return /^[0-9]+[A-Z]?$/i.test(unit) ? `#${unit}` : unit;
}

/** Street line saved to the profile: "123 Main St, #4" or "123 Main St, Suite 200". */
export function combineStreetAndUnit(street: string, unit: string): string {
  const s = street.trim().replace(/\s+/g, " ");
  const u = unit.trim().replace(/\s+/g, " ");
  return u ? `${s}, ${unitLabel(u)}` : s;
}

const UNIT_SUFFIX = /^(.*\S),\s*(#\s?[0-9A-Z-]+|(?:apt|apartment|unit|suite|ste|app|appartement|bureau)\.?\s+\S+)$/i;

/** Reverses `combineStreetAndUnit` for editing; anything else stays in the street line. */
export function splitStreetAndUnit(streetLine: string): { street: string; unit: string } {
  const match = UNIT_SUFFIX.exec(streetLine.trim());
  if (!match) return { street: streetLine.trim(), unit: "" };
  const unit = match[2]!.startsWith("#") ? match[2]!.slice(1).trim() : match[2]!;
  return { street: match[1]!, unit };
}

/** Form values from the profile address (empty when none on file). */
export function addressToForm(address: Partial<Address> | null | undefined): AddressFormValues {
  if (!address) return EMPTY_ADDRESS_FORM;
  const { street, unit } = splitStreetAndUnit(address.streetAddress ?? "");
  const province = (address.stateProvince ?? "").trim().toUpperCase();
  return {
    street,
    unit,
    city: (address.city ?? "").trim(),
    province: CANADIAN_PROVINCE_CODES.has(province) ? province : "",
    postalCode: formatPostalCode(address.zipPostalCode ?? ""),
  };
}

/** The `address` for `updateCustomerProfile` (country is always Canada). */
export function formToAddress(values: AddressFormValues): Address {
  return {
    streetAddress: combineStreetAndUnit(values.street, values.unit),
    city: values.city.trim().replace(/\s+/g, " "),
    stateProvince: values.province,
    zipPostalCode: formatPostalCode(values.postalCode),
    country: "CA",
  };
}

/** One-line display: "123 Main St, Toronto ON M5H 1A1". */
export function formatAddressLine(address: Partial<Address> | null | undefined): string {
  if (!address) return "";
  const region = [address.stateProvince, address.zipPostalCode].filter((p) => p?.trim()).join(" ");
  return [address.streetAddress, [address.city, region].filter((p) => p?.trim()).join(" ")]
    .filter((p) => p?.trim())
    .join(", ");
}
