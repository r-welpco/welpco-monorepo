"use client";

import { CANADIAN_PROVINCES, CANADIAN_PROVINCE_CODES } from "@welpco/validation";

import { Field, FormLine, Input } from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { useCanadianProvinceLabels } from "@/lib/i18n/use-canadian-provinces";

export interface AddressValue {
  streetAddress: string;
  city: string;
  stateProvince: string;
  zipPostalCode: string;
}

export type AddressErrors = Partial<Record<keyof AddressValue, string>>;

export interface AddressFieldLabels {
  streetAddress: string;
  city: string;
  stateProvince: string;
  zipPostalCode: string;
  streetPlaceholder: string;
  cityPlaceholder: string;
  zipPlaceholder: string;
  provincePlaceholder: string;
}

export interface AddressValidationLabels {
  streetRequired: string;
  cityRequired: string;
  provinceRequired: string;
  postalInvalid: string;
}

export function addressFrom(
  address: Partial<Record<keyof AddressValue, string | null>> | null | undefined,
): AddressValue {
  return {
    streetAddress: address?.streetAddress ?? "",
    city: address?.city ?? "",
    stateProvince: address?.stateProvince ?? "",
    zipPostalCode: formatPostalCode(address?.zipPostalCode ?? ""),
  };
}

/** "m5h1a1" → "M5H 1A1" as it is typed. */
export function formatPostalCode(text: string): string {
  const clean = text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return clean.length > 3 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
}

/** Same rules as the classic address form. */
export function validateAddress(value: AddressValue, v: AddressValidationLabels): AddressErrors {
  const errors: AddressErrors = {};
  if (value.streetAddress.trim().length < 5) errors.streetAddress = v.streetRequired;
  if (value.city.trim().length < 2) errors.city = v.cityRequired;
  if (!CANADIAN_PROVINCE_CODES.has(value.stateProvince)) errors.stateProvince = v.provinceRequired;
  if (!/^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(formatPostalCode(value.zipPostalCode))) {
    errors.zipPostalCode = v.postalInvalid;
  }
  return errors;
}

/** Canadian street address: street, then city / province / postal code. */
export function AddressFields({
  value,
  onChange,
  errors,
  labels,
  disabled,
}: {
  value: AddressValue;
  onChange: (key: keyof AddressValue, value: string) => void;
  errors: AddressErrors;
  labels: AddressFieldLabels;
  disabled?: boolean;
}) {
  const provinceLabels = useCanadianProvinceLabels();
  return (
    <>
      <Field label={labels.streetAddress} error={errors.streetAddress}>
        {(ids) => (
          <Input
            id={ids.id}
            aria-describedby={ids.describedBy}
            aria-invalid={ids.invalid}
            value={value.streetAddress}
            onChange={(event) => onChange("streetAddress", event.target.value)}
            placeholder={labels.streetPlaceholder}
            autoComplete="address-line1"
            disabled={disabled}
          />
        )}
      </Field>
      <FormLine>
        <Field label={labels.city} error={errors.city}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              value={value.city}
              onChange={(event) => onChange("city", event.target.value)}
              placeholder={labels.cityPlaceholder}
              autoComplete="address-level2"
              disabled={disabled}
            />
          )}
        </Field>
        <Field label={labels.zipPostalCode} error={errors.zipPostalCode}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              value={value.zipPostalCode}
              onChange={(event) => onChange("zipPostalCode", formatPostalCode(event.target.value))}
              placeholder={labels.zipPlaceholder}
              autoComplete="postal-code"
              autoCapitalize="characters"
              disabled={disabled}
            />
          )}
        </Field>
      </FormLine>
      <Field label={labels.stateProvince} error={errors.stateProvince}>
        {(ids) => (
          <Select
            id={ids.id}
            aria-describedby={ids.describedBy}
            aria-invalid={ids.invalid}
            value={value.stateProvince}
            onChange={(next) => onChange("stateProvince", next)}
            autoComplete="address-level1"
            disabled={disabled}
          >
            <option value="">{labels.provincePlaceholder}</option>
            {CANADIAN_PROVINCES.map((province) => (
              <option key={province.code} value={province.code}>
                {provinceLabels[province.code] ?? province.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </>
  );
}
