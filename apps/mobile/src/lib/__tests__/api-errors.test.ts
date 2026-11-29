import {
  API_ERROR_CODES,
  ApiClientError,
  apiErrorCode,
  HUMAN_CHECK_ACTIONS,
  incompleteSignupNextStep,
  isNetworkError,
  isRateLimited,
  marketplacePolicyViolations,
  parseTurnstileEmbedMessage,
} from "@welpco/api-client";
import { joinList } from "../format";

describe("API error helpers (@welpco/api-client)", () => {
  it("reads the BFF code from the body or the error", () => {
    expect(apiErrorCode(new ApiClientError("x", 409, undefined, { code: "ACCOUNT_EXISTS" }))).toBe(
      API_ERROR_CODES.accountExists,
    );
    expect(apiErrorCode(new ApiClientError("x", 409, "ROLE_LOCKED"))).toBe(API_ERROR_CODES.roleLocked);
    expect(apiErrorCode(new Error("plain"))).toBeUndefined();
  });

  it("classifies offline and rate-limited requests", () => {
    expect(isNetworkError(new ApiClientError("Network error occurred", 0))).toBe(true);
    expect(isNetworkError(new ApiClientError("Bad", 400))).toBe(false);
    expect(isRateLimited(new ApiClientError("Too many", 429))).toBe(true);
  });

  it("extracts nextStep from INCOMPLETE_SIGNUP only", () => {
    const incomplete = new ApiClientError("x", 422, "INCOMPLETE_SIGNUP", {
      code: "INCOMPLETE_SIGNUP",
      missingFields: ["identity"],
      nextStep: "identity",
    });
    expect(incompleteSignupNextStep(incomplete)).toBe("identity");
    expect(incompleteSignupNextStep(new ApiClientError("x", 422))).toBeNull();
  });

  it("returns policy violations, deduplicated and filtered", () => {
    const policy = new ApiClientError("x", 400, undefined, {
      code: "MARKETPLACE_DESCRIPTION_POLICY_VIOLATION",
      violations: ["phone", "email", "phone", "unknown"],
      fields: ["bio"],
    });
    expect(marketplacePolicyViolations(policy)).toEqual(["phone", "email"]);
    expect(marketplacePolicyViolations(new ApiClientError("x", 400))).toBeNull();
  });
});

describe("parseTurnstileEmbedMessage", () => {
  const action = HUMAN_CHECK_ACTIONS.signupBegin;

  it("accepts well-formed embed messages", () => {
    expect(
      parseTurnstileEmbedMessage(JSON.stringify({ source: "welpco-turnstile", type: "token", action, token: "t" })),
    ).toEqual({ source: "welpco-turnstile", type: "token", action, token: "t" });
    expect(
      parseTurnstileEmbedMessage(JSON.stringify({ source: "welpco-turnstile", type: "unavailable", action })),
    ).toMatchObject({ type: "unavailable" });
  });

  it("rejects foreign, malformed or unknown-action messages", () => {
    expect(parseTurnstileEmbedMessage("not json")).toBeNull();
    expect(parseTurnstileEmbedMessage(JSON.stringify({ source: "other", type: "token", action, token: "t" }))).toBeNull();
    expect(
      parseTurnstileEmbedMessage(JSON.stringify({ source: "welpco-turnstile", type: "token", action: "register", token: "t" })),
    ).toBeNull();
    expect(parseTurnstileEmbedMessage(JSON.stringify({ source: "welpco-turnstile", type: "token", action }))).toBeNull();
  });
});

describe("joinList", () => {
  it("joins policy violation labels as a sentence", () => {
    expect(joinList(["an email address", "a phone number"], "en")).toBe("an email address and a phone number");
    expect(joinList(["une adresse courriel"], "fr")).toBe("une adresse courriel");
  });
});
