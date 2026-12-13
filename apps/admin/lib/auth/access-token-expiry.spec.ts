import assert from "node:assert/strict";
import { test } from "node:test";
import { accessTokenExpiresAt } from "./access-token-expiry";

const token = (payload: object) =>
  `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;

test("reads the expiry from the token", () => {
  assert.equal(accessTokenExpiresAt(token({ sub: "admin-1", exp: 1_800_000_000 })), 1_800_000_000_000);
});

test("falls back to fifteen minutes when the token cannot be read", () => {
  for (const unreadable of [undefined, "", "not-a-token", "a.%%%.c", token({ sub: "admin-1" })]) {
    const before = Date.now();
    const expires = accessTokenExpiresAt(unreadable);
    assert.ok(expires >= before + 15 * 60 * 1000 && expires <= Date.now() + 15 * 60 * 1000);
  }
});
