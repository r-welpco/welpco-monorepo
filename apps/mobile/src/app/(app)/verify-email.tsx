import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiClientError, EmailAlreadyVerifiedError, HUMAN_CHECK_ACTIONS } from "@welpco/api-client";
import {
  resendVerificationEmail,
  verifyEmailCode,
} from "@welpco/api-client/services/auth-session-service";
import { Button, Callout, CodeInput, FORM_SPACING, Heading, IconTile, Screen, SPACE, Text } from "@welpco/ui-native";
import { createVerificationCodeSchema } from "@welpco/validation";
import { useAuth } from "@/auth/auth-context";
import { useHumanCheck } from "@/human-check/human-check";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

/**
 * Email verification by 6-digit code (docs/mobile-phase-1-plan.md, D3). Not a
 * gate: "Later" returns home, where a banner keeps offering it.
 */
export default function VerifyEmailScreen() {
  const t = useTranslations("auth.verification");
  const tm = useTranslations("mobile");
  const router = useRouter();
  const { account, markEmailVerified } = useAuth();
  const humanCheck = useHumanCheck();
  const errorMessage = useErrorMessage();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  const schema = createVerificationCodeSchema({ codeFormat: t("validation.codeFormat") });
  const email = account?.email ?? "";

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function verify(value: string) {
    if (verifying) return;
    const parsed = schema.safeParse({ code: value });
    setNotice(null);
    if (!parsed.success) {
      setError(t("errors.codeRequired"));
      return;
    }
    if (!email) {
      setError(t("errors.missingEmail"));
      return;
    }
    setError(null);
    setVerifying(true);
    try {
      await verifyEmailCode(email, parsed.data.code);
      markEmailVerified();
      leave();
    } catch (err) {
      // 404 (wrong code) and 400 (used / expired) share one message.
      const rejected = err instanceof ApiClientError && (err.statusCode === 400 || err.statusCode === 404);
      setError(rejected ? t("errors.verifyFailed") : errorMessage(err, t("errors.verifyFailed")));
    } finally {
      setVerifying(false);
    }
  }

  async function resend() {
    if (resending) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const human = await humanCheck(HUMAN_CHECK_ACTIONS.resendVerification);
      if (!human) {
        setError(tm("humanCheck.cancelled"));
        return;
      }
      await resendVerificationEmail(human);
      setCode("");
      setNotice(tm("verify.resent"));
    } catch (err) {
      const alreadyVerified =
        err instanceof EmailAlreadyVerifiedError ||
        (err instanceof ApiClientError && err.statusCode === 400 && /already verified/i.test(err.message));
      if (alreadyVerified) {
        markEmailVerified();
        leave();
        return;
      }
      setError(errorMessage(err, t("errors.resendFailed")));
    } finally {
      setResending(false);
    }
  }

  return (
    <Screen centered>
      <View style={styles.header}>
        <IconTile icon="mail-outline" size={56} style={styles.mark} />
        <Heading size="7">{t("title")}</Heading>
        <Text color="muted">
          {`${t("codeSentPrefix")} `}
          <Text weight="medium">{email}</Text>
        </Text>
      </View>

      {error ? <Callout tone="danger">{error}</Callout> : null}
      {notice ? <Callout tone="success">{notice}</Callout> : null}

      <CodeInput
        label={t("codeLabel")}
        value={code}
        onChangeText={(v) => {
          setCode(v);
          setError(null);
        }}
        onComplete={verify}
        autoFocus
        editable={!verifying}
      />

      <Button onPress={() => verify(code)} loading={verifying}>
        {t("verify")}
      </Button>

      <View style={styles.secondary}>
        <Button variant="ghost" onPress={resend} loading={resending}>
          {t("resendCode")}
        </Button>
        <Button variant="ghost" color="neutral" onPress={leave}>
          {tm("verify.later")}
        </Button>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: FORM_SPACING.titleGap },
  mark: { marginBottom: 12 },
  secondary: { gap: SPACE["1"] },
});
