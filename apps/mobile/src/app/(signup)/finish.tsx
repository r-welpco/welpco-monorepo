import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { incompleteSignupNextStep } from "@welpco/api-client";
import { finishSignup, getSignupState } from "@welpco/api-client/services/signup-service";
import { Button, Callout, FORM_SPACING, Heading, Screen, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { routeForStep } from "@/auth/signup-flow";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

type Phase = "finishing" | "done" | "failed";

/**
 * Calls `POST /signup/finish` on arrival, then confirms. The main app opens
 * when the user continues (completeSignup reloads the account, which flips
 * the root layout's guards).
 */
export default function FinishStep() {
  const t = useTranslations("auth.register.finish");
  const tm = useTranslations("mobile.signup");
  const tb = useTranslations("auth.register.begin");
  const router = useRouter();
  const { colors } = useTheme();
  const { applySignupState, completeSignup } = useAuth();
  const errorMessage = useErrorMessage();
  const [phase, setPhase] = useState<Phase>("finishing");
  const [error, setError] = useState<string | null>(null);
  const [continuing, setContinuing] = useState(false);

  const finish = useCallback(async () => {
    setPhase("finishing");
    setError(null);
    try {
      await finishSignup();
      setPhase("done");
    } catch (err) {
      const next = incompleteSignupNextStep(err);
      if (next) {
        // A required step is missing: refresh state and go back to it.
        await applySignupState(await getSignupState());
        router.replace(routeForStep(next));
        return;
      }
      setError(errorMessage(err, t("errors.finishFailed")));
      setPhase("failed");
    }
  }, [applySignupState, errorMessage, router, t]);

  useEffect(() => {
    void finish();
  }, [finish]);

  async function handleContinue() {
    setContinuing(true);
    try {
      await completeSignup();
    } catch (err) {
      setError(errorMessage(err, t("errors.finishFailed")));
      setContinuing(false);
    }
  }

  if (phase === "finishing") {
    return (
      <Screen centered scroll={false} contentStyle={styles.center}>
        <ActivityIndicator color={colors.roles.primary[9]} />
      </Screen>
    );
  }

  return (
    <Screen centered>
      {phase === "done" ? (
        <View style={styles.header}>
          <Heading size="7">{t("title")}</Heading>
          <Text color="muted">{t("description")}</Text>
        </View>
      ) : null}
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {phase === "done" ? (
        <Button onPress={handleContinue} loading={continuing} style={styles.action}>
          {tm("finishContinue")}
        </Button>
      ) : (
        <Button variant="soft" onPress={() => void finish()} style={styles.action}>
          {tb("retry")}
        </Button>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center" },
  header: { gap: FORM_SPACING.titleGap },
  action: { marginTop: SPACE["2"] },
});
