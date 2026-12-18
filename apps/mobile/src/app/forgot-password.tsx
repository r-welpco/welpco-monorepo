import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Illustration } from "@/components/illustration";
import { useRouter } from "expo-router";
import { HUMAN_CHECK_ACTIONS } from "@welpco/api-client";
import { requestPasswordResetEmail } from "@welpco/api-client/services/auth-session-service";
import { Button, Callout, FORM_SPACING, Heading, Screen, SPACE, Text, TextField } from "@welpco/ui-native";
import { createForgotPasswordSchema, fieldErrors } from "@welpco/validation";
import { useHumanCheck } from "@/human-check/human-check";
import { useLocale, useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

/**
 * Requests the reset email. The link opens the web reset page; universal
 * links into the app come with Phase 4 (docs/mobile-phase-1-plan.md, D2).
 */
export default function ForgotPasswordScreen() {
  const t = useTranslations("auth.forgotPassword");
  const tm = useTranslations("mobile");
  const tc = useTranslations("auth.common");
  const locale = useLocale();
  const router = useRouter();
  const humanCheck = useHumanCheck();
  const errorMessage = useErrorMessage();
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const schema = createForgotPasswordSchema({ emailInvalid: t("validation.emailInvalid") });

  async function handleSubmit() {
    if (sending) return;
    const parsed = schema.safeParse({ email });
    setError(null);
    if (!parsed.success) {
      setFieldError(fieldErrors<"email">(parsed.error).email ?? null);
      return;
    }
    setFieldError(null);
    setSending(true);
    try {
      const human = await humanCheck(HUMAN_CHECK_ACTIONS.passwordReset);
      if (!human) {
        setError(tm("humanCheck.cancelled"));
        return;
      }
      await requestPasswordResetEmail({
        email: parsed.data.email,
        preferredLocale: locale,
        turnstileToken: human.turnstileToken,
      });
      setSentTo(parsed.data.email);
    } catch (err) {
      setError(errorMessage(err, t("errors.sendFailed")));
    } finally {
      setSending(false);
    }
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace("/login"));

  if (sentTo) {
    return (
      <Screen centered>
        <Illustration name="messages" />
        <Heading size="7">{t("title")}</Heading>
        <Callout tone="success">{t("successMessage", { email: sentTo })}</Callout>
        <Text color="muted">{tm("forgotPassword.openInBrowser")}</Text>
        <Button onPress={back}>{t("backToSignIn")}</Button>
      </Screen>
    );
  }

  return (
    <Screen centered>
      <View style={styles.header}>
        <Illustration name="key" />
        <Heading size="7">{t("title")}</Heading>
        <Text color="muted">{t("description")}</Text>
      </View>
      {error ? <Callout tone="danger">{error}</Callout> : null}
      <TextField
        label={t("email")}
        required
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setFieldError(null);
        }}
        error={fieldError}
        placeholder={tc("emailPlaceholder")}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="send"
        onSubmitEditing={handleSubmit}
      />
      <Button onPress={handleSubmit} loading={sending}>
        {t("submit")}
      </Button>
      <Button variant="ghost" color="neutral" onPress={back} style={styles.back}>
        {t("backToSignIn")}
      </Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: FORM_SPACING.titleGap },
  back: { marginTop: -SPACE["2"] },
});
