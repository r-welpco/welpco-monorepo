"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { Btn, Callout, Field, FormLine, Input, Textarea } from "@/components/next/ui";
import { useUpdateWelperProfile } from "@/lib/hooks/use-profile";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import type { WelperProfile } from "@/types";

import { Panel, SaveFoot } from "@/components/next/ui/panel";

/** Same limits as the BFF profile rules. */
const BIO_MIN = 20;
const BIO_MAX = 600;

interface AboutValues {
  firstName: string;
  lastName: string;
  phone: string;
  bio: string;
}

type AboutField = keyof AboutValues;

function valuesFrom(profile: WelperProfile | null | undefined): AboutValues {
  return {
    firstName: profile?.firstName ?? "",
    lastName: profile?.lastName ?? "",
    phone: profile?.phoneNumber?.formatted || profile?.phoneNumber?.number || "",
    bio: profile?.bio ?? "",
  };
}

/** Phone text → the object the API expects (same parsing as the classic form). */
function parsePhone(phone: string) {
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, "");
  const countryCode = phone.startsWith("+") ? phone.match(/^\+(\d{1,3})/)?.[0] || "+1" : "+1";
  return { countryCode, number: digits.replace(/^1/, "").slice(-10), formatted: phone };
}

/** Name, phone and bio: what customers read on the public profile. */
export function AboutPanel({
  userId,
  profile,
}: {
  userId: string;
  profile: WelperProfile | null | undefined;
}) {
  const t = useTranslations("next.profile.panels.about");
  const apiErrorMessage = useApiErrorMessage();
  const update = useUpdateWelperProfile();

  const saved = valuesFrom(profile);
  const [draft, setDraft] = useState<AboutValues | null>(null);
  const [errors, setErrors] = useState<Partial<Record<AboutField, string>>>({});
  const [justSaved, setJustSaved] = useState(false);

  const values = draft ?? saved;
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  const bioLength = values.bio.trim().length;

  function set(key: AboutField, value: string) {
    setDraft({ ...values, [key]: value });
    setErrors((current) => ({ ...current, [key]: undefined }));
    setJustSaved(false);
  }

  async function save() {
    if (update.isPending) return;
    const found: Partial<Record<AboutField, string>> = {};
    if (values.firstName.trim().length < 2) found.firstName = t("errors.firstName");
    if (values.lastName.trim().length < 2) found.lastName = t("errors.lastName");
    if (values.phone.replace(/\D/g, "").length < 7) found.phone = t("errors.phone");
    if (bioLength < BIO_MIN) found.bio = t("errors.bioMin", { min: BIO_MIN });
    else if (bioLength > BIO_MAX) found.bio = t("errors.bioMax", { max: BIO_MAX });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await update.mutateAsync({
        userId,
        data: {
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          phoneNumber: parsePhone(values.phone.trim()),
          bio: values.bio.trim(),
          photoUrl: profile?.photoUrl,
          profileVisibility: profile?.profileVisibility,
        },
      });
      setDraft(null);
      setJustSaved(true);
    } catch {
      // Shown from the mutation below.
    }
  }

  const saveError = update.error instanceof Error ? apiErrorMessage(update.error, "bio") : null;

  return (
    <Panel
      Icon={UserRound}
      title={t("title")}
      lead={t("lead")}
      footer={
        <SaveFoot
          note={dirty ? t("unsaved") : justSaved ? t("saved") : null}
          tone={!dirty && justSaved ? "good" : "muted"}
        >
          <Btn onClick={() => void save()} loading={update.isPending} disabled={!dirty || update.isPending}>
            {t("save")}
          </Btn>
        </SaveFoot>
      }
    >
      {saveError && draft ? (
        <Callout tone="red" role="alert">
          {saveError}
        </Callout>
      ) : null}

      <FormLine>
        <Field label={t("firstName")} error={errors.firstName}>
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
        <Field label={t("lastName")} error={errors.lastName}>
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
        <Field label={t("phone")} hint={t("phoneHint")} error={errors.phone}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              type="tel"
              inputMode="tel"
              value={values.phone}
              onChange={(event) => set("phone", event.target.value)}
              placeholder="+1 (416) 555-0100"
              autoComplete="tel"
            />
          )}
        </Field>
      </FormLine>

      <Field
        label={t("bio")}
        hint={t("bioCount", { count: bioLength, max: BIO_MAX })}
        error={errors.bio}
      >
        {(ids) => (
          <Textarea
            id={ids.id}
            aria-describedby={ids.describedBy}
            aria-invalid={ids.invalid}
            rows={6}
            value={values.bio}
            maxLength={BIO_MAX}
            onChange={(event) => set("bio", event.target.value)}
            placeholder={t("bioPlaceholder")}
          />
        )}
      </Field>
    </Panel>
  );
}
