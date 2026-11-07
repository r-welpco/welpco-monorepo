import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Button,
  Callout,
  FORM_SPACING,
  Heading,
  Screen,
  SPACE,
  StepHeader,
  Text,
  TextLink,
} from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { useAuth } from "./auth-context";
import { previousRoute, stepProgress, type WizardStep } from "./signup-flow";

interface SignupStepLayoutProps {
  step: WizardStep;
  title: string;
  description: string;
  error?: string | null;
  onContinue: () => void;
  continuing: boolean;
  children: ReactNode;
}

/** Frame shared by the signup steps: progress, copy, form, Continue, save-and-exit. */
export function SignupStepLayout({
  step,
  title,
  description,
  error,
  onContinue,
  continuing,
  children,
}: SignupStepLayoutProps) {
  const t = useTranslations("auth.register.chrome");
  const tc = useTranslations("auth.common");
  const router = useRouter();
  const { signupState, signOut } = useAuth();
  if (!signupState) return null;

  const { current, total } = stepProgress(signupState, step);
  const back = previousRoute(signupState, step);

  return (
    <Screen>
      <StepHeader
        current={current}
        total={total}
        stepLabel={t("stepOf", { current, total })}
        onBack={back ? () => router.replace(back) : undefined}
        backLabel={tc("back")}
      />
      <View style={styles.header}>
        <Heading size="6">{title}</Heading>
        <Text color="muted">{description}</Text>
      </View>
      {error ? <Callout tone="danger">{error}</Callout> : null}
      <View style={styles.fields}>{children}</View>
      <Button onPress={onContinue} loading={continuing} style={styles.continue}>
        {tc("continue")}
      </Button>
      <View style={styles.footer}>
        <Text size="2" color="muted" align="center">
          {t("progressSavedHint")}
        </Text>
        <Text size="2" align="center">
          <TextLink onPress={signOut}>{t("saveAndContinueLater")}</TextLink>
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: FORM_SPACING.titleGap },
  fields: { gap: FORM_SPACING.fieldGap },
  continue: { marginTop: SPACE["2"] },
  footer: { gap: SPACE["1"], marginTop: SPACE["2"] },
});
