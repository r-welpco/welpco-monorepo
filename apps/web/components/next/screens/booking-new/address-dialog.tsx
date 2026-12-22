"use client";

import { errorText } from "@/lib/api/error-text";
import { useState } from "react";
import { useTranslations } from "next-intl";

import { Btn, Callout, Skeleton } from "@/components/next/ui";
import {
  AddressFields,
  addressFrom,
  validateAddress,
  type AddressErrors,
  type AddressValue,
} from "@/components/next/ui/address-fields";
import { Dialog } from "@/components/next/ui/dialog";
import { useCustomerProfile, useUpdateCustomerProfile } from "@/lib/hooks/use-profile";
import { useCustomerProfileLabels } from "@/lib/i18n/use-dashboard-labels";
import { useAuthStore } from "@/stores/authStore";
import type { CustomerProfile } from "@/types";

/**
 * Home address without leaving the booking: saves to the customer profile,
 * which is where a new booking reads it from.
 */
export function AddressDialog({
  open,
  onOpenChange,
  title,
  description,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** When given, the caller closes the dialog after a save (it gets the saved profile). */
  onSaved?: (updated: CustomerProfile) => void;
}) {
  const labels = useCustomerProfileLabels();
  const tCommon = useTranslations("next.shell.common");
  const user = useAuthStore((s) => s.user);
  const userId = user?.id ?? "";
  const { data: profile } = useCustomerProfile(userId, open && user?.role === "customer");
  const update = useUpdateCustomerProfile();

  const [draft, setDraft] = useState<AddressValue | null>(null);
  const [errors, setErrors] = useState<AddressErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const value = draft ?? addressFrom(profile?.address);

  function close() {
    setDraft(null);
    setErrors({});
    setSaveError(null);
    onOpenChange(false);
  }

  async function save() {
    if (!profile || !userId || update.isPending) return;
    const found = validateAddress(value, labels.form.validation);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaveError(null);
    try {
      const updated = await update.mutateAsync({
        userId,
        data: {
          firstName: profile.firstName,
          lastName: profile.lastName,
          phone: profile.phone,
          address: {
            streetAddress: value.streetAddress.trim(),
            city: value.city.trim(),
            stateProvince: value.stateProvince,
            zipPostalCode: value.zipPostalCode,
            country: profile.address?.country || "CA",
          },
        },
      });
      if (onSaved) {
        setDraft(null);
        setErrors({});
        setSaveError(null);
        onSaved(updated);
      } else {
        close();
      }
    } catch (err) {
      setSaveError(errorText(err, labels.loadError));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={title}
      description={description}
      busy={update.isPending}
      footer={
        <>
          <Btn variant="secondary" disabled={update.isPending} onClick={close}>
            {labels.form.cancel}
          </Btn>
          <Btn loading={update.isPending} disabled={!profile} onClick={() => void save()}>
            {tCommon("save")}
          </Btn>
        </>
      }
    >
      {saveError ? (
        <Callout tone="red" role="alert">
          {saveError}
        </Callout>
      ) : null}
      {profile ? (
        <AddressFields
          value={value}
          errors={errors}
          labels={labels.form.addressFields}
          disabled={update.isPending}
          onChange={(key, next) => {
            setDraft({ ...value, [key]: next });
            setErrors((current) => ({ ...current, [key]: undefined }));
          }}
        />
      ) : (
        <Skeleton height={220} style={{ borderRadius: 12 }} />
      )}
    </Dialog>
  );
}
