import { useMemo, useRef, useState } from "react";
import { Linking } from "react-native";
import { useRouter } from "expo-router";
import { API_ERROR_CODES, apiErrorCode } from "@welpco/api-client";
import { submitIdentityStep } from "@welpco/api-client/services/signup-service";
import {
  Checkbox,
  DateField,
  PhoneField,
  Text,
  TextField,
  TextLink,
  type TextFieldRef,
} from "@welpco/ui-native";
import {
  createIdentitySchema,
  fieldErrors,
  fromE164,
  phoneDialCode,
  SUPPORTED_PHONE_COUNTRIES,
  toIdentityStepPayload,
  type SupportedPhoneCountry,
} from "@welpco/validation";
import { useAuth } from "@/auth/auth-context";
import { routeForSignupState } from "@/auth/signup-flow";
import { SignupStepLayout } from "@/auth/signup-step-layout";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { WEB_URL } from "@/lib/config";
import { useErrorMessage } from "@/lib/errors";

type Field =
  | "firstName"
  | "lastName"
  | "countryCode"
  | "phoneNational"
  | "dateOfBirth"
  | "acceptTos"
  | "acceptPrivacy";

/** Picker opens around a typical adult birth year. */
function yearsAgo(years: number): Date {
  const d = new Date();
  return new Date(d.getFullYear() - years, d.getMonth(), d.getDate());
}

export default function IdentityStep() {
  const t = useTranslations("auth.register.steps.identity");
  const tm = useTranslations("mobile.signup");
  const tc = useTranslations("auth.common");
  const locale = useLocale();
  const router = useRouter();
  const { signupState, applySignupState } = useAuth();
  const errorMessage = useErrorMessage();
  const lastNameRef = useRef<TextFieldRef>(null);
  const phoneRef = useRef<TextFieldRef>(null);

  const filled = signupState?.filledData.identity;
  const filledPhone = fromE164(filled?.phone);
  const role = signupState?.selectedRole ?? "customer";

  const [firstName, setFirstName] = useState(filled?.firstName ?? "");
  const [lastName, setLastName] = useState(filled?.lastName ?? "");
  const [country, setCountry] = useState<SupportedPhoneCountry>(filledPhone?.country ?? "CA");
  const [phone, setPhone] = useState(filledPhone?.national ?? "");
  const [dob, setDob] = useState<string | null>(filled?.dateOfBirth ?? null);
  const [acceptTos, setAcceptTos] = useState(Boolean(filled?.tosAcceptedAt));
  const [acceptPrivacy, setAcceptPrivacy] = useState(Boolean(filled?.privacyAcceptedAt));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const countries = useMemo(
    () =>
      SUPPORTED_PHONE_COUNTRIES.map((code) => ({
        code,
        dialCode: phoneDialCode(code),
        label: t(`countries.${code}`),
      })),
    [t],
  );

  const schema = createIdentitySchema(
    {
      firstNameRequired: t("validation.firstNameRequired"),
      firstNameMax: t("validation.firstNameMax"),
      lastNameRequired: t("validation.lastNameRequired"),
      lastNameMax: t("validation.lastNameMax"),
      countryRequired: t("validation.countryRequired"),
      phoneRequired: t("validation.phoneRequired"),
      phoneInvalid: t("validation.phoneInvalid"),
      dobRequired: t("validation.dobRequired"),
      dobInvalid: t("validation.dobInvalid"),
      dobMinAge: t("validation.dobMinAge"),
      welperMinorUnavailable: t("minorComingSoon.description"),
      tosRequired: t("validation.tosRequired"),
      privacyRequired: t("validation.privacyRequired"),
    },
    { role },
  );

  const clear = (field: Field) => setErrors((prev) => ({ ...prev, [field]: undefined }));
  const legalUrl = (page: "terms" | "privacy") =>
    `${WEB_URL}${locale === "fr" ? "/fr" : ""}/legal/${page}`;

  async function handleContinue() {
    if (saving) return;
    setError(null);
    const parsed = schema.safeParse({
      firstName,
      lastName,
      countryCode: country,
      phoneNational: phone,
      dateOfBirth: dob ?? "",
      acceptTos,
      acceptPrivacy,
    });
    if (!parsed.success) {
      setErrors(fieldErrors<Field>(parsed.error));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const state = await submitIdentityStep(toIdentityStepPayload(parsed.data, filled ?? {}));
      await applySignupState(state);
      router.replace(routeForSignupState(state));
    } catch (err) {
      setError(
        apiErrorCode(err) === API_ERROR_CODES.minorSignupUnavailable
          ? t("minorComingSoon.description")
          : errorMessage(err, tc("somethingWentWrong")),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <SignupStepLayout
      step="identity"
      title={t("title")}
      description={t("description")}
      error={error}
      onContinue={handleContinue}
      continuing={saving}
    >
      <TextField
        label={t("firstName")}
        required
        value={firstName}
        onChangeText={(v) => {
          setFirstName(v);
          clear("firstName");
        }}
        error={errors.firstName}
        placeholder={t("firstNamePlaceholder")}
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => lastNameRef.current?.focus()}
      />
      <TextField
        ref={lastNameRef}
        label={t("lastName")}
        required
        value={lastName}
        onChangeText={(v) => {
          setLastName(v);
          clear("lastName");
        }}
        error={errors.lastName}
        placeholder={t("lastNamePlaceholder")}
        autoComplete="family-name"
        textContentType="familyName"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => phoneRef.current?.focus()}
      />
      <PhoneField
        ref={phoneRef}
        label={t("phone")}
        required
        countries={countries}
        country={country}
        onCountryChange={(code) => {
          setCountry(code as SupportedPhoneCountry);
          clear("phoneNational");
        }}
        value={phone}
        onChangeText={(v) => {
          setPhone(v);
          clear("phoneNational");
        }}
        placeholder={t("phonePlaceholder")}
        pickerTitle={tm("countryPickerTitle")}
        pickerCloseLabel={tm("pickerDone")}
        error={errors.phoneNational ?? errors.countryCode}
      />
      <DateField
        label={t("dateOfBirth")}
        required
        value={dob}
        onChange={(v) => {
          setDob(v);
          clear("dateOfBirth");
        }}
        placeholder={tm("dobPlaceholder")}
        locale={dateLocale(locale)}
        doneLabel={tm("pickerDone")}
        maximumDate={new Date()}
        initialPickerDate={yearsAgo(25)}
        helper={t("dobHint")}
        error={errors.dateOfBirth}
      />
      <Checkbox
        checked={acceptTos}
        onChange={(v) => {
          setAcceptTos(v);
          clear("acceptTos");
        }}
        accessibilityLabel={`${t("tosPrefix")} ${t("tosLink")}`}
        label={
          <Text size="2">
            {`${t("tosPrefix")} `}
            <TextLink onPress={() => Linking.openURL(legalUrl("terms"))}>{t("tosLink")}</TextLink>
          </Text>
        }
        error={errors.acceptTos}
      />
      <Checkbox
        checked={acceptPrivacy}
        onChange={(v) => {
          setAcceptPrivacy(v);
          clear("acceptPrivacy");
        }}
        accessibilityLabel={`${t("privacyPrefix")} ${t("privacyLink")}`}
        label={
          <Text size="2">
            {`${t("privacyPrefix")} `}
            <TextLink onPress={() => Linking.openURL(legalUrl("privacy"))}>{t("privacyLink")}</TextLink>
          </Text>
        }
        error={errors.acceptPrivacy}
      />
    </SignupStepLayout>
  );
}
