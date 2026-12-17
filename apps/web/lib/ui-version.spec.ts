import assert from "node:assert/strict";
import { it } from "node:test";
import { resolveUiVersion } from "./ui-version";

it("honours the default and explicit choices in each rollout mode", () => {
  assert.equal(resolveUiVersion(undefined, "opt-in"), "classic");
  assert.equal(resolveUiVersion(undefined, "on"), "next");
  assert.equal(resolveUiVersion("classic", "on"), "classic");
  assert.equal(resolveUiVersion("next", "opt-in"), "next");
  assert.equal(resolveUiVersion("next", "off"), "classic");
});
