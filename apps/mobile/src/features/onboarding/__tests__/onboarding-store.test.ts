import * as SecureStore from "expo-secure-store";
import { hasSeenOnboarding, markOnboardingSeen, resetOnboardingForTests } from "../onboarding-store";

jest.mock("expo-secure-store", () => ({
  getItem: jest.fn(),
  setItemAsync: jest.fn(() => Promise.resolve()),
}));

const getItem = SecureStore.getItem as jest.Mock;
const setItemAsync = SecureStore.setItemAsync as jest.Mock;

describe("onboarding store", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetOnboardingForTests();
  });

  it("is unseen on a fresh install", () => {
    getItem.mockReturnValue(null);
    expect(hasSeenOnboarding()).toBe(false);
  });

  it("reads the stored flag once", () => {
    getItem.mockReturnValue("1");
    expect(hasSeenOnboarding()).toBe(true);
    expect(hasSeenOnboarding()).toBe(true);
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it("treats a storage failure as unseen", () => {
    getItem.mockImplementation(() => {
      throw new Error("keychain unavailable");
    });
    expect(hasSeenOnboarding()).toBe(false);
  });

  it("marks as seen right away and saves it", () => {
    getItem.mockReturnValue(null);
    expect(hasSeenOnboarding()).toBe(false);
    markOnboardingSeen();
    expect(hasSeenOnboarding()).toBe(true);
    expect(setItemAsync).toHaveBeenCalledWith("welpco.onboardingSeen", "1");
  });
});
