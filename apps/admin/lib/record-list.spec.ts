import assert from "node:assert/strict";
import { test } from "node:test";
import { invalidBookingFilter, listHref, readList } from "./record-list";

test("filter URLs preserve literal email characters, sort, false values and user offsets", () => {
  const { filters, sort, offset } = readList("users", {
    search: "  jay_doe+work%@example.test ", emailVerified: "false", provinceCode: "on",
    status: "invalid", sortBy: "email", sortDir: "asc", offset: "25", includeDisplay: "true",
  });
  assert.deepEqual(filters, { search: "jay_doe+work%@example.test", emailVerified: "false", provinceCode: "ON" });
  const href = listHref("users", filters, sort, offset);
  assert.equal(href, "/users?emailVerified=false&provinceCode=ON&search=jay_doe%2Bwork%25%40example.test&sortBy=email&sortDir=asc&offset=25");
  assert.ok(!listHref("users", filters, sort).includes("offset"));
});

test("booking page links keep the schedule sort and ignore unrelated or repeated parameters", () => {
  const { filters, sort, offset } = readList("bookings", {
    status: ["pending", "disputed"], search: "unknown", offset: "50", page: "2", sortBy: "scheduledDate", sortDir: "asc",
  });
  assert.equal(offset, 25);
  assert.equal(listHref("bookings", filters, sort, offset), "/bookings?sortBy=scheduledDate&sortDir=asc&page=2");
  assert.deepEqual(readList("bookings", { page: "-9", sortBy: "email" }), {
    filters: {}, sort: { sortBy: "createdAt", sortDir: "desc" }, offset: 0,
  });
});

test("invalid booking references, participant IDs, dates and conflicting filters are actionable", () => {
  assert.equal(invalidBookingFilter({ reference: "00ABCDEF", dateFrom: "2028-02-29", dateTo: "2028-02-29" }), undefined);
  assert.match(invalidBookingFilter({ reference: "00ABCD%" })!, /booking ID/);
  assert.match(invalidBookingFilter({ customerId: "00ABCDEF" })!, /customer ID/);
  assert.match(invalidBookingFilter({ dateFrom: "2026-02-29" })!, /valid scheduled date/);
  assert.match(invalidBookingFilter({ status: "disputed", paymentIssue: "true" })!, /accepted bookings/);
});
