import { useState } from "react";
import { useRouter } from "expo-router";
import { API_ERROR_CODES, apiErrorCode } from "@welpco/api-client";
import { submitSelectRoleStep } from "@welpco/api-client/services/signup-service";
import { ChoiceCard, ChoiceGroup } from "@welpco/ui-native";
import type { SelectedRole } from "@welpco/types";
import { useAuth } from "@/auth/auth-context";
import { routeForSignupState } from "@/auth/signup-flow";
import { SignupStepLayout } from "@/auth/signup-step-layout";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";

export default function RoleStep() {
  const t = useTranslations("auth.register.steps.selectRole");
  const tm = useTranslations("mobile.errors");
  const tc = useTranslations("auth.common");
  const tr = useTranslations("mobile.onboarding.role");
  const router = useRouter();
  const { signupState, applySignupState } = useAuth();
  const errorMessage = useErrorMessage();
  const [role, setRole] = useState<SelectedRole | null>(signupState?.selectedRole ?? null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleContinue() {
    if (!signupState || saving) return;
    if (!role) {
      setFieldError(t("validation.required"));
      return;
    }
    setError(null);
    // Re-submitting the same role would revoke the session tokens for nothing.
    if (role === signupState.selectedRole && signupState.completedSteps.includes("selectRole")) {
      router.replace(routeForSignupState(signupState));
      return;
    }
    setSaving(true);
    try {
      const { accessToken, refreshToken, ...state } = await submitSelectRoleStep({ role });
      // select-role revokes the previous tokens and returns new ones.
      await applySignupState(state, { accessToken, refreshToken });
      router.replace(routeForSignupState(state));
    } catch (err) {
      setError(
        apiErrorCode(err) === API_ERROR_CODES.roleLocked
          ? tm("roleLocked")
          : errorMessage(err, tc("somethingWentWrong")),
      );
    } finally {
      setSaving(false);
    }
  }

  function choose(next: SelectedRole) {
    setRole(next);
    setFieldError(null);
  }

  return (
    <SignupStepLayout
      step="selectRole"
      title={t("title")}
      description={t("description")}
      error={error}
      onContinue={handleContinue}
      continuing={saving}
    >
      <ChoiceGroup accessibilityLabel={t("radiogroupAriaLabel")} error={fieldError}>
        <ChoiceCard
          icon="search-outline"
          title={t("customerTitle")}
          description={t("customerDescription")}
          examples={[tr("customer.one"), tr("customer.two"), tr("customer.three")]}
          selected={role === "customer"}
          onPress={() => choose("customer")}
        />
        <ChoiceCard
          icon="briefcase-outline"
          title={t("welperTitle")}
          description={t("welperDescription")}
          examples={[tr("welper.one"), tr("welper.two"), tr("welper.three")]}
          selected={role === "welper"}
          onPress={() => choose("welper")}
        />
      </ChoiceGroup>
    </SignupStepLayout>
  );
}
