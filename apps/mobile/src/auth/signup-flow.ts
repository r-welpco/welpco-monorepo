import type { SignupStateDto, SignupStepName } from "@welpco/types";

/**
 * Server-driven signup navigation (docs/mobile-phase-1-plan.md, D7). The BFF
 * decides `nextStep`; these helpers map it onto app routes. Only the required
 * steps live in the app's signup flow; everything else is post-signup setup.
 */

export type WizardStep = "selectRole" | "identity" | "welperBio";
export type SignupRoute = "/role" | "/identity" | "/bio" | "/finish";

const STEP_ROUTES: Record<WizardStep, SignupRoute> = {
  selectRole: "/role",
  identity: "/identity",
  welperBio: "/bio",
};

function isWizardStep(step: SignupStepName | null | undefined): step is WizardStep {
  return step === "selectRole" || step === "identity" || step === "welperBio";
}

/** Where an unfinished signup should be: the BFF's next required step, or finish. */
export function routeForSignupState(state: Pick<SignupStateDto, "nextStep">): SignupRoute {
  return isWizardStep(state.nextStep) ? STEP_ROUTES[state.nextStep] : "/finish";
}

/** Route for a step name reported by the BFF (e.g. a 422 `nextStep`); finish when unknown. */
export function routeForStep(step: string | null | undefined): SignupRoute {
  return isWizardStep(step as SignupStepName) ? STEP_ROUTES[step as WizardStep] : "/finish";
}

/** Before a role is chosen the BFF only knows `["selectRole"]`; show the shortest real path (customer). */
const DEFAULT_TOTAL = 2;

/** "Step X of Y" for a wizard screen, from the BFF's `requiredSteps`. */
export function stepProgress(
  state: Pick<SignupStateDto, "requiredSteps" | "selectedRole">,
  step: WizardStep,
): { current: number; total: number } {
  const steps = state.selectedRole ? state.requiredSteps : [];
  const index = steps.indexOf(step);
  const total = steps.length || DEFAULT_TOTAL;
  return { current: index >= 0 ? index + 1 : 1, total };
}

/**
 * Previous wizard screen, for Back. The role can be changed until identity is
 * saved, so Back from identity returns to role selection.
 */
export function previousRoute(
  state: Pick<SignupStateDto, "requiredSteps">,
  step: WizardStep,
): SignupRoute | null {
  const index = state.requiredSteps.indexOf(step);
  const previous = index > 0 ? state.requiredSteps[index - 1] : null;
  return isWizardStep(previous) ? STEP_ROUTES[previous] : null;
}
