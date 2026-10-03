import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conversionRate, growthRate, itemConversion, previousPeriod, visitToOrderConversion } from "../../lib/analytics/metrics";
import { analyticsClientEventSchema, normalizeSearchQuery } from "../../lib/analytics/events";

describe("analytics metric definitions", () => {
  it("uses the declared visit-to-order denominator and treats an empty denominator as unknown", () => {
    assert.equal(visitToOrderConversion(40, 2), 5);
    assert.equal(conversionRate(1, 0), null);
  });

  it("does not claim growth when the previous period had no sample", () => {
    assert.equal(growthRate(4, 0), null);
    assert.equal(growthRate(0, 0), 0);
    assert.equal(growthRate(15, 10), 50);
  });

  it("creates an immediately preceding date range with equal inclusive length", () => {
    assert.deepEqual(previousPeriod("2026-03-01", "2026-03-31"), { from: "2026-01-29", to: "2026-02-28" });
  });

  it("calculates item conversion as ordered quantity divided by item views", () => {
    assert.equal(itemConversion(20, 3), 15);
    assert.equal(itemConversion(0, 1), null);
  });
});

describe("privacy-sensitive search normalization", () => {
  it("normalizes ordinary queries and drops obvious email and phone inputs", () => {
    assert.equal(normalizeSearchQuery("  Chicken   Burger "), "chicken burger");
    assert.equal(normalizeSearchQuery("person@example.com"), null);
    assert.equal(normalizeSearchQuery("+92 300 1234567"), null);
  });

  it("drops unexpected contact fields from a client event payload", () => {
    const parsed = analyticsClientEventSchema.parse({
      type: "marketplace_view", eventId: "00000000-0000-4000-8000-000000000001",
      visitorId: "00000000-0000-4000-8000-000000000002", sessionId: "00000000-0000-4000-8000-000000000003",
      citySlug: "sillanwalieats", source: "marketplace", phone: "03001234567", address: "private",
    });
    assert.equal("phone" in parsed, false);
    assert.equal("address" in parsed, false);
  });
});
