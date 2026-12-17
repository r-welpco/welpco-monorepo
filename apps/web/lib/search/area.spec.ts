import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobFromSearch, normalizePostalCode } from "./area";

describe("customer search area", () => {
  it("normalizes an editable Canadian postal code", () => {
    assert.equal(normalizePostalCode(" h2x-1y4 "), "H2X 1Y4");
    assert.equal(normalizePostalCode(""), null);
    assert.equal(normalizePostalCode("12 Main Street"), null);
  });

  it("keeps search terms intact without inferring a category", () => {
    const path = jobFromSearch("  cleaning & care?  ", "h2x1y4");
    assert.equal(path, "/dashboard/marketplace/new?q=cleaning+%26+care%3F&postalCode=H2X+1Y4");
  });

  it("leaves the job blank without a query or usable area", () => {
    assert.equal(jobFromSearch(" ", "45.501, -73.567"), "/dashboard/marketplace/new");
  });

  it("respects the job title length limit", () => {
    assert.equal(jobFromSearch("a".repeat(250)), "/dashboard/marketplace/new?q=" + "a".repeat(200));
  });
});
