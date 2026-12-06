"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { Btn, Callout, Field, FormLine, Input } from "@/components/next/ui";
import {
  AddressFields,
  addressFrom,
  validateAddress,
  type AddressErrors,
  type AddressValue,
} from "@/components/next/ui/address-fields";
import { Panel, SaveFoot } from "@/components/next/ui/panel";
import { useUpdateCustomerProfile } from "@/lib/hooks/use-profile";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import { useCustomerProfileLabels } from "@/lib/i18n/use-dashboard-labels";
import type { CustomerProfile } from "@/types";

interface PersonalValues {
  firstName: string;
  lastName: string;
  phone: string;
  address: AddressValue;
}

type NameField = "firstName" | "lastName" | "phone";

function valuesFrom(profile: CustomerProfile | null | undefined): PersonalValues {
  return {
    firstName: profile?.firstName ?? "",
    lastName: profile?.lastName ?? "",
    phone: profile?.phone ?? "",
    address: addressFrom(profile?.address),
  };
}

/** Name, phone and home address: what a Welper needs to reach and find you. */
export function CustomerPersonalPanel({
  userId,
  profile,
}: {
  userId: string;
  profile: CustomerProfile | null | undefined;
}) {
  const t = useTranslations("next.profile.customer");
  const labels = useCustomerProfileLabels().form;
  const apiErrorMessage = useApiErrorMessage();
  const update = useUpdateCustomerProfile();

  const saved = valuesFrom(profile);
  const [draft, setDraft] = useState<PersonalValues | null>(null);
  const [errors, setErrors] = useState<Partial<Record<NameField, string>>>({});
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const values = draft ?? saved;
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);

  function set(key: NameField, value: string) {
    setDraft({ ...values, [key]: value });
    setErrors((current) => ({ ...current, [key]: undefined }));
    setJustSaved(false);
  }

  async function save() {
    if (update.isPending) return;
    const v = labels.validation;
    const found: Partial<Record<NameField, string>> = {};
    if (values.firstName.trim().length < 2) found.firstName = v.firstNameRequired;
    if (values.lastName.trim().length < 2) found.lastName = v.lastNameRequired;
    if (values.phone.trim().length < 7) found.phone = v.phoneRequired;
    const foundAddress = validateAddress(values.address, v);
    setErrors(found);
    setAddressErrors(foundAddress);
    if (Object.keys(found).length > 0 || Object.keys(foundAddress).length > 0) return;
    setSaveError(null);
    try {
      await update.mutateAsync({
        userId,
        data: {
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          phone: values.phone.trim(),
          address: {
            streetAddress: values.address.streetAddress.trim(),
            city: values.address.city.trim(),
            stateProvince: values.address.stateProvince,
            zipPostalCode: values.address.zipPostalCode,
            country: profile?.address?.country || "CA",
          },
        },
      });
      setDraft(null);
      setJustSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? apiErrorMessage(err) : labels.addressIncomplete);
    }
  }

  const hasErrors = Object.values({ ...errors, ...addressErrors }).some(Boolean);

  return (
    <Panel
      Icon={UserRound}
      title={t("personalTitle")}
      lead={t("personalLead")}
      footer={
        <SaveFoot
          note={hasErrors ? t("fixErrors") : dirty ? t("unsaved") : justSaved ? labels.saved : null}
          tone={hasErrors ? "bad" : !dirty && justSaved ? "good" : "muted"}
        >
          <Btn onClick={() => void save()} loading={update.isPending} disabled={!dirty}>
            {labels.save}
          </Btn>
        </SaveFoot>
      }
    >
      {saveError ? (
        <Callout tone="red" role="alert">
          {saveError}
        </Callout>
      ) : null}

      <FormLine>
        <Field label={labels.firstName} error={errors.firstName}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              value={values.firstName}
              onChange={(event) => set("firstName", event.target.value)}
              autoComplete="given-name"
            />
          )}
        </Field>
        <Field label={labels.lastName} error={errors.lastName}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              value={values.lastName}
              onChange={(event) => set("lastName", event.target.value)}
              autoComplete="family-name"
            />
          )}
        </Field>
      </FormLine>

      <Field label={labels.phone} hint={t("phoneHint")} error={errors.phone}>
        {(ids) => (
          <Input
            id={ids.id}
            aria-describedby={ids.describedBy}
            aria-invalid={ids.invalid}
            type="tel"
            inputMode="tel"
            value={values.phone}
            onChange={(event) => set("phone", event.target.value)}
            placeholder={labels.phonePlaceholder}
            autoComplete="tel"
          />
        )}
      </Field>

      <h4 className="nx-panel-sub">{t("addressTitle")}</h4>
      <p className="nx-muted nx-profile-sub-lead">{t("addressLead")}</p>
      <AddressFields
        value={values.address}
        errors={addressErrors}
        labels={labels.addressFields}
        onChange={(key, next) => {
          setDraft({ ...values, address: { ...values.address, [key]: next } });
          setAddressErrors((current) => ({ ...current, [key]: undefined }));
          setJustSaved(false);
        }}
      />
    </Panel>
  );
}
