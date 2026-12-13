import { useRef, useState } from "react";
import { BrandMark } from "@/features/explore/top-bar";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { API_ERROR_CODES, apiErrorCode, HUMAN_CHECK_ACTIONS } from "@welpco/api-client";
import {
  Button,
  Callout,
  FORM_SPACING,
  Heading,
  PasswordField,
  Screen,
  SPACE,
  Text,
  TextField,
  TextLink,
  type TextFieldRef,
} from "@welpco/ui-native";
import { createCredentialsSchema, fieldErrors, scorePassword } from "@welpco/validation";
import { useAuth } from "@/auth/auth-context";
import { useHumanCheck } from "@/human-check/human-check";
import { BackHeader } from "@/features/welper-setup/back-header";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

type Field = "email" | "password";

export default function SignUpScreen() {
  const t = useTranslations("auth.register.begin");
  const tm = useTranslations("mobile");
  const tc = useTranslations("auth.common");
  const router = useRouter();
  const tb = useTranslations("mobile.onboarding.guest");
  const { beginSignup } = useAuth();
  const humanCheck = useHumanCheck();
  const errorMessage = useErrorMessage();
  const passwordRef = useRef<TextFieldRef>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<{ message: string; accountExists?: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const schema = createCredentialsSchema({
    emailInvalid: t("validation.emailInvalid"),
    passwordMinLength: t("validation.passwordMinLength"),
    passwordMaxLength: t("validation.passwordMaxLength"),
  });

  const score = scorePassword(password);
  const strengthLabels = [
    "",
    t("strengthWeak"),
    t("strengthFair"),
    t("strengthGood"),
    t("strengthStrong"),
  ] as const;
  const strength =
    password.length === 0
      ? null
      : password.length < 8
        ? { score: 1 as const, label: t("strengthTooShort") }
        : { score, label: score < 3 ? `${strengthLabels[score]}${t("strengthHint")}` : strengthLabels[score] };

  async function handleSubmit() {
    if (submitting) return;
    const parsed = schema.safeParse({ email, password });
    setFormError(null);
    if (!parsed.success) {
      setErrors(fieldErrors<Field>(parsed.error));
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const human = await humanCheck(HUMAN_CHECK_ACTIONS.signupBegin);
      if (!human) {
        setFormError({ message: tm("humanCheck.cancelled") });
        return;
      }
      // Success switches the app to the signup flow (root layout guards).
      await beginSignup({ ...parsed.data, turnstileToken: human.turnstileToken });
    } catch (err) {
      if (apiErrorCode(err) === API_ERROR_CODES.accountExists) {
        setFormError({ message: t("errors.accountExists"), accountExists: true });
      } else {
        setFormError({ message: errorMessage(err, t("errors.createFailed")) });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen centered header={<BackHeader label={tb("back")} />}>
      <View style={styles.header}>
        <View style={styles.mark}>
          <BrandMark size={44} />
        </View>
        <Heading size="7">{t("title")}</Heading>
        <Text weight="medium">{tb("roles")}</Text>
        <Text color="muted">{t("description")}</Text>
      </View>

      {formError ? (
        <View style={styles.formError}>
          <Callout tone="danger">{formError.message}</Callout>
          {formError.accountExists ? (
            <Button variant="soft" onPress={() => router.replace("/login")}>
              {t("signInLink")}
            </Button>
          ) : null}
        </View>
      ) : null}

      <View style={styles.fields}>
        <TextField
          label={t("email")}
          required
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            setErrors((prev) => ({ ...prev, email: undefined }));
          }}
          error={errors.email}
          placeholder={tc("emailPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <PasswordField
          ref={passwordRef}
          label={t("password")}
          required
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={errors.password}
          placeholder={t("passwordPlaceholder")}
          showLabel={tm("password.show")}
          hideLabel={tm("password.hide")}
          strength={strength}
          strengthAccessibilityLabel={t("passwordStrengthAria")}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
        />
      </View>

      <Button onPress={handleSubmit} loading={submitting}>
        {tc("continue")}
      </Button>

      <Text size="2" align="center" color="muted">
        {`${t("alreadyHaveAccount")} `}
        <TextLink onPress={() => router.replace("/login")}>{t("signInLink")}</TextLink>
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: FORM_SPACING.titleGap },
  mark: { marginBottom: 12 },
  fields: { gap: FORM_SPACING.fieldGap },
  formError: { gap: SPACE["3"] },
});
