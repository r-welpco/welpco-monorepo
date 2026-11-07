import { PAYOUT_CTA, payoutState, type ConnectStatus } from "../status";

const base: ConnectStatus = {
  hasAccount: true,
  onboardingComplete: false,
  chargesEnabled: false,
  payoutsEnabled: false,
  detailsSubmitted: false,
};

describe("payoutState", () => {
  it("is not connected without an account or status", () => {
    expect(payoutState(undefined)).toBe("notConnected");
    expect(payoutState({ ...base, hasAccount: false })).toBe("notConnected");
  });

  it("needs action while onboarding is unfinished or payouts are off", () => {
    expect(payoutState(base)).toBe("actionNeeded");
    expect(payoutState({ ...base, onboardingComplete: true, chargesEnabled: true })).toBe("actionNeeded");
    expect(payoutState({ ...base, detailsSubmitted: true })).toBe("actionNeeded");
  });

  it("is in review once everything is submitted but Stripe hasn't enabled payments", () => {
    expect(payoutState({ ...base, onboardingComplete: true, detailsSubmitted: true })).toBe("inReview");
  });

  it("is connected when charges and payouts are enabled", () => {
    expect(
      payoutState({ ...base, onboardingComplete: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true }),
    ).toBe("connected");
  });

  it("maps each state to its button", () => {
    expect(PAYOUT_CTA).toEqual({ notConnected: "setUp", actionNeeded: "continue", inReview: "review", connected: "manage" });
  });
});
