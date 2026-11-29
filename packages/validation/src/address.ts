import { z } from "zod";

/**
 * Canadian home address, mirroring the web customer-address dialog and the
 * BFF `IsValidAddress` validator (province code + A1A 1A1 postal code).
 */

/** Canadian provinces and territories (ISO 3166-2 codes), same list as the BFF. */
export const CANADIAN_PROVINCES = [
  { code: "AB", label: "Alberta" },
  { code: "BC", label: "British Columbia" },
  { code: "MB", label: "Manitoba" },
  { code: "NB", label: "New Brunswick" },
  { code: "NL", label: "Newfoundland and Labrador" },
  { code: "NS", label: "Nova Scotia" },
  { code: "NT", label: "Northwest Territories" },
  { code: "NU", label: "Nunavut" },
  { code: "ON", label: "Ontario" },
  { code: "PE", label: "Prince Edward Island" },
  { code: "QC", label: "Quebec" },
  { code: "SK", label: "Saskatchewan" },
  { code: "YT", label: "Yukon" },
] as const;

export type CanadianProvinceCode = (typeof CANADIAN_PROVINCES)[number]["code"];

export const CANADIAN_PROVINCE_CODES: ReadonlySet<string> = new Set<string>(
  CANADIAN_PROVINCES.map((p) => p.code),
);

/** Canadian postal code: A1A 1A1 (space or dash optional). */
export const CANADIAN_POSTAL_CODE_REGEX = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/;

export const ADDRESS_STREET_MIN = 5;
export const ADDRESS_CITY_MIN = 2;

export interface AddressMessages {
  streetRequired: string;
  cityRequired: string;
  provinceRequired: string;
  postalInvalid: string;
}

export function createAddressSchema(m: AddressMessages) {
  return z.object({
    streetAddress: z.string().min(ADDRESS_STREET_MIN, m.streetRequired),
    city: z.string().min(ADDRESS_CITY_MIN, m.cityRequired),
    stateProvince: z.string().refine((val) => CANADIAN_PROVINCE_CODES.has(val), m.provinceRequired),
    zipPostalCode: z.string().regex(CANADIAN_POSTAL_CODE_REGEX, m.postalInvalid),
    country: z.string().optional(),
  });
}

export type AddressFormValues = z.infer<ReturnType<typeof createAddressSchema>>;
