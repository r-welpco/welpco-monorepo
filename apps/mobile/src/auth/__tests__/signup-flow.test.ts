import type { SignupStateDto } from "@welpco/types";
import { previousRoute, routeForSignupState, routeForStep, stepProgress } from "../signup-flow";

function state(overrides: Partial<SignupStateDto>): SignupStateDto {
  return {
    userId: "u1",
    email: "ada@example.com",
    signupCompleted: false,
    emailVerified: false,
    selectedRole: null,
    completedSteps: [],
    nextStep: "selectRole",
    requiredSteps: ["selectRole"],
    filledData: {},
    ...overrides,
  } as SignupStateDto;
}

const WELPER = ["selectRole", "identity", "welperBio"] as SignupStateDto["requiredSteps"];
const CUSTOMER = ["selectRole", "identity"] as SignupStateDto["requiredSteps"];

describe("routeForSignupState", () => {
  it("maps each required step to its screen", () => {
    expect(routeForSignupState(state({ nextStep: "selectRole" }))).toBe("/role");
    expect(routeForSignupState(state({ nextStep: "identity" }))).toBe("/identity");
    expect(routeForSignupState(state({ nextStep: "welperBio" }))).toBe("/bio");
  });

  it("goes to finish when every required step is done", () => {
    expect(routeForSignupState(state({ nextStep: null }))).toBe("/finish");
  });

  it("treats post-signup setup steps as finish (they live in the app, not the wizard)", () => {
    expect(routeForSignupState(state({ nextStep: "welperServiceArea" }))).toBe("/finish");
  });
});

describe("routeForStep", () => {
  it("routes a 422 INCOMPLETE_SIGNUP nextStep back to its screen", () => {
    expect(routeForStep("identity")).toBe("/identity");
    expect(routeForStep("welperBio")).toBe("/bio");
    expect(routeForStep("somethingElse")).toBe("/finish");
    expect(routeForStep(null)).toBe("/finish");
  });
});

describe("stepProgress", () => {
  it("numbers steps from the role's required steps", () => {
    const welper = state({ selectedRole: "welper", requiredSteps: WELPER });
    expect(stepProgress(welper, "selectRole")).toEqual({ current: 1, total: 3 });
    expect(stepProgress(welper, "welperBio")).toEqual({ current: 3, total: 3 });

    const customer = state({ selectedRole: "customer", requiredSteps: CUSTOMER });
    expect(stepProgress(customer, "identity")).toEqual({ current: 2, total: 2 });
  });

  it("shows step 1 of 2 before a role is chosen", () => {
    expect(stepProgress(state({}), "selectRole")).toEqual({ current: 1, total: 2 });
  });
});

describe("previousRoute", () => {
  it("lets Back return to the previous required step", () => {
    const welper = state({ selectedRole: "welper", requiredSteps: WELPER });
    expect(previousRoute(welper, "welperBio")).toBe("/identity");
    expect(previousRoute(welper, "identity")).toBe("/role");
    expect(previousRoute(welper, "selectRole")).toBeNull();
  });
});
