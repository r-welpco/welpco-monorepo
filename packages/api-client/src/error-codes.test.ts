import { describe, expect, it } from "vitest";
import { ApiClientError } from "./client";
import {
  API_ERROR_CODES,
  apiErrorCode,
  apiErrorMessage,
  incompleteSignupNextStep,
  isNetworkError,
  isRateLimited,
  marketplacePolicyViolations,
} from "./error-codes";

describe("apiErrorCode", () => {
  it("prefers the code in the response body", () => {
    const error = new ApiClientError("x", 409, "OLD", { code: "ACCOUNT_EXISTS" });
    expect(apiErrorCode(error)).toBe(API_ERROR_CODES.accountExists);
  });

  it("falls back to the error's own code", () => {
    expect(apiErrorCode(new ApiClientError("x", 401, "NO_TOKEN"))).toBe(API_ERROR_CODES.noToken);
    expect(apiErrorCode(new ApiClientError("x", 400, "A", { code: 42 }))).toBe("A");
  });

  it("is undefined for anything that is not an API error", () => {
    expect(apiErrorCode(new Error("boom"))).toBeUndefined();
    expect(apiErrorCode(null)).toBeUndefined();
  });
});

describe("isNetworkError / isRateLimited", () => {
  it("recognises status 0 as a network failure", () => {
    expect(isNetworkError(new ApiClientError("Failed to fetch", 0))).toBe(true);
    expect(isNetworkError(new ApiClientError("Server error", 500))).toBe(false);
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("recognises 429", () => {
    expect(isRateLimited(new ApiClientError("Too many", 429))).toBe(true);
    expect(isRateLimited(new ApiClientError("Bad", 400))).toBe(false);
  });
});

describe("incompleteSignupNextStep", () => {
  it("returns the next step from an INCOMPLETE_SIGNUP body", () => {
    const error = new ApiClientError("Incomplete", 422, undefined, {
      code: "INCOMPLETE_SIGNUP",
      nextStep: "identity",
    });
    expect(incompleteSignupNextStep(error)).toBe("identity");
  });

  it("is null for other errors or a body without a step", () => {
    expect(incompleteSignupNextStep(new ApiClientError("x", 422, "INCOMPLETE_SIGNUP", {}))).toBeNull();
    expect(incompleteSignupNextStep(new ApiClientError("x", 409, "ROLE_LOCKED", { nextStep: "identity" }))).toBeNull();
    expect(incompleteSignupNextStep(new Error("x"))).toBeNull();
  });
});

describe("marketplacePolicyViolations", () => {
  const code = API_ERROR_CODES.marketplacePolicyViolation;

  it("returns the known violations once each", () => {
    const error = new ApiClientError("Policy", 400, code, {
      code,
      violations: ["phone", "email", "phone", "something-new"],
    });
    expect(marketplacePolicyViolations(error)).toEqual(["phone", "email"]);
  });

  it("is an empty list when the body names none", () => {
    expect(marketplacePolicyViolations(new ApiClientError("Policy", 400, code, { code }))).toEqual([]);
  });

  it("is null for other errors", () => {
    expect(marketplacePolicyViolations(new ApiClientError("Bad", 400, "OTHER", { violations: ["email"] }))).toBeNull();
    expect(marketplacePolicyViolations("nope")).toBeNull();
  });
});

describe("apiErrorMessage", () => {
  it("returns the BFF message", () => {
    expect(apiErrorMessage(new ApiClientError("x", 400, undefined, { message: "Phone is required" }))).toBe(
      "Phone is required",
    );
  });

  it("returns the first validation message from an array", () => {
    const error = new ApiClientError("x", 400, undefined, { message: ["email must be an email", "too short"] });
    expect(apiErrorMessage(error)).toBe("email must be an email");
  });

  it("is null without a usable message", () => {
    expect(apiErrorMessage(new ApiClientError("Failed to fetch", 0))).toBeNull();
    expect(apiErrorMessage(new ApiClientError("x", 400, undefined, { message: "   " }))).toBeNull();
    expect(apiErrorMessage(new Error("x"))).toBeNull();
  });
});
