import { useRef, useState } from "react";
import { BrandMark } from "@/features/explore/top-bar";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiClientError } from "@welpco/api-client";
import {
  Button,
  Callout,
  FORM_SPACING,
  Heading,
  PasswordField,
  Screen,
  Text,
  TextField,
  TextLink,
  type TextFieldRef,
} from "@welpco/ui-native";
import { createLoginSchema, fieldErrors } from "@welpco/validation";
import { useAuth } from "@/auth/auth-context";
import { BackHeader } from "@/features/welper-setup/back-header";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

type Field = "email" | "password";

export default function LoginScreen() {
  const t = useTranslations("auth.login");
  const tm = useTranslations("mobile");
  const tc = useTranslations("auth.common");
  const router = useRouter();
  const tb = useTranslations("mobile.onboarding.guest");
  const { signIn } = useAuth();
  const errorMessage = useErrorMessage();
  const passwordRef = useRef<TextFieldRef>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const schema = createLoginSchema({
    emailInvalid: t("validation.emailInvalid"),
    passwordRequired: tm("password.required"),
  });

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
      await signIn(parsed.data.email, parsed.data.password);
    } catch (err) {
      const invalid = err instanceof ApiClientError && err.statusCode === 401;
      setFormError(invalid ? t("errors.invalidCredentials") : errorMessage(err, t("errors.signInFailed")));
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
        <Text color="muted">{t("subtitle")}</Text>
      </View>

      {formError ? <Callout tone="danger">{formError}</Callout> : null}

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
          showLabel={tm("password.show")}
          hideLabel={tm("password.hide")}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
        />
        <Text size="2" align="right">
          <TextLink onPress={() => router.push("/forgot-password")}>{t("forgotPassword")}</TextLink>
        </Text>
      </View>

      <Button onPress={handleSubmit} loading={submitting}>
        {t("signIn")}
      </Button>

      <Text size="2" align="center" color="muted">
        {`${t("newToWelpco")} `}
        <TextLink onPress={() => router.push("/sign-up")}>{t("createAccount")}</TextLink>
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: FORM_SPACING.titleGap },
  mark: { marginBottom: 12 },
  fields: { gap: FORM_SPACING.fieldGap },
});
