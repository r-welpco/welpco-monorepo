import assert from "node:assert/strict";
import { test } from "node:test";
import { promoExpiryIso, torontoDateTime } from "./promo-expiry";

test("Toronto expiry round-trips in summer and winter", () => {
  assert.equal(promoExpiryIso("2026-10-13T23:59"), "2026-10-14T03:59:00.000Z");
  assert.equal(promoExpiryIso("2026-12-13T23:59"), "2026-12-14T04:59:00.000Z");
  assert.equal(torontoDateTime("2026-12-14T04:59:00.000Z"), "2026-12-13T23:59");
  assert.equal(promoExpiryIso(""), null);
});
test("rejects invalid dates and nonexistent daylight-saving wall clocks", () => {
  assert.throws(() => promoExpiryIso("2026-03-08T02:30"));
  assert.throws(() => promoExpiryIso("2026-02-30T12:00"));
});
