import { useState } from "react";
import { useRouter } from "expo-router";
import { submitWelperBioStep } from "@welpco/api-client/services/signup-service";
import { TextArea } from "@welpco/ui-native";
import { BIO_MAX, BIO_MIN, createWelperBioSchema, fieldErrors } from "@welpco/validation";
import { useAuth } from "@/auth/auth-context";
import { routeForSignupState } from "@/auth/signup-flow";
import { SignupStepLayout } from "@/auth/signup-step-layout";
import { useTranslations } from "@/i18n";
import { useBioPolicyMessage, useErrorMessage } from "@/lib/errors";

export default function BioStep() {
  const t = useTranslations("auth.register.steps.welperBio");
  const tc = useTranslations("auth.common");
  const router = useRouter();
  const { signupState, applySignupState } = useAuth();
  const errorMessage = useErrorMessage();
  const bioPolicyMessage = useBioPolicyMessage();
  const [bio, setBio] = useState(signupState?.filledData.welperBio?.bio ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Raw templates, filled by the validation package like the web does.
  const schema = createWelperBioSchema({
    bioMin: t.raw("validation.bioMin") as string,
    bioMax: t.raw("validation.bioMax") as string,
  });

  const length = bio.trim().length;
  const counter =
    length < BIO_MIN
      ? t("minCharsRemaining", { count: BIO_MIN - length, min: BIO_MIN })
      : t("charsRemaining", { count: BIO_MAX - length });

  async function handleContinue() {
    if (saving) return;
    setError(null);
    const parsed = schema.safeParse({ bio });
    if (!parsed.success) {
      setFieldError(fieldErrors<"bio">(parsed.error).bio ?? null);
      return;
    }
    setFieldError(null);
    setSaving(true);
    try {
      const state = await submitWelperBioStep(parsed.data);
      await applySignupState(state);
      router.replace(routeForSignupState(state));
    } catch (err) {
      const policy = bioPolicyMessage(err);
      if (policy) setFieldError(policy);
      else setError(errorMessage(err, tc("somethingWentWrong")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SignupStepLayout
      step="welperBio"
      title={t("title")}
      description={t("description")}
      error={error}
      onContinue={handleContinue}
      continuing={saving}
    >
      <TextArea
        label={t("bioLabel")}
        required
        value={bio}
        onChangeText={(v) => {
          setBio(v);
          setFieldError(null);
        }}
        placeholder={t("bioPlaceholder")}
        counter={counter}
        maxLength={BIO_MAX + 50}
        error={fieldError}
      />
    </SignupStepLayout>
  );
}
