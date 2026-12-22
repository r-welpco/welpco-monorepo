import assert from "node:assert/strict";
import { it } from "node:test";
import { ApiClientError } from "@welpco/api-client";
import { errorText, isMissing } from "./api/error-text";

it("shows the server's reason for a refusal and our own words for everything technical", () => {
  const say = (error: unknown) => errorText(error, "Try again");
  assert.equal(say(new ApiClientError("This time is taken.", 409)), "This time is taken.");
  assert.equal(say(new ApiClientError("Failed to fetch", 0)), "Try again");
  assert.equal(say(new ApiClientError("Internal server error", 500)), "Try again");
  assert.equal(say(new ApiClientError("Session expired. Please login again.", 401)), "Try again");
  assert.equal(say(new TypeError("Failed to fetch")), "Try again");
  assert.equal(say(null), "Try again");
});

it("tells an address that leads nowhere from a failure worth retrying", () => {
  assert.equal(isMissing(new ApiClientError("Not found", 404)), true);
  assert.equal(isMissing(new ApiClientError("Unavailable", 503)), false);
  assert.equal(isMissing(null), false);
});
