import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { canonicalPakistaniPhone } from "../lib/phone.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { customerLoginSchema, customerSignupSchema, customerSignupPasswordFormSchema, customerSignupVerificationSchema } from "../lib/customer/validation.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { anonymousDiscoveryProfileSchema, clearAnonymousTransferState, parseAnonymousDiscoveryProfile, readAnonymousDiscoveryProfile, readCustomerDiscoveryCacheKey, writeAnonymousDiscoveryProfile } from "../lib/customer/anonymous-profile.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { createDiscoveryContext, resolveDaypart } from "../lib/discovery/context.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { discoveryTagsFromSearch, legacyItemTagsToDiscoveryTags } from "../lib/discovery/taxonomy.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { bayesianQualityScore, DISCOVERY_RANKING_VERSION, DISCOVERY_RANKING_WEIGHTS, rankCandidates } from "../lib/discovery/ranking.ts";

test("Pakistani phone variants normalize to one local customer key", () => {
  assert.equal(canonicalPakistaniPhone("0302-6767428"), "03026767428");
  assert.equal(canonicalPakistaniPhone("+923026767428"), "03026767428");
  assert.equal(canonicalPakistaniPhone("0302676742"), null);
});

test("customer credentials enforce bounded validated fields while preserving password whitespace", () => {
  const accepted = customerSignupSchema.safeParse({ fullName: "  Ayesha Khan ", phone: "+923026767428" });
  assert.equal(accepted.success, true);
  if (accepted.success) {
    assert.equal(accepted.data.fullName, "Ayesha Khan");
    assert.equal(accepted.data.phone, "03026767428");
  }
  assert.equal(customerSignupSchema.safeParse({ fullName: " ", phone: "03026767428" }).success, false);
  assert.equal(customerSignupVerificationSchema.safeParse({ fullName: "Ayesha Khan", phone: "03026767428", code: "123456" }).success, true);
  assert.equal(customerSignupPasswordFormSchema.safeParse({ password: "  secure pass  ", confirmPassword: "  secure pass  " }).success, true);
  assert.equal(customerSignupPasswordFormSchema.safeParse({ password: "  secure pass  ", confirmPassword: "secure pass" }).success, false);
  assert.equal(customerSignupPasswordFormSchema.safeParse({ password: "short", confirmPassword: "short" }).success, false);
  assert.equal(customerLoginSchema.safeParse({ phone: "03026767428", password: "x".repeat(129) }).success, false);
});

test("anonymous profile parsing enforces version, taxonomy, and strict collection bounds", () => {
  const profile = {
    version: 1, anonymousVisitorId: "e526b631-55cb-4a65-998f-0f8a397d91d4", explicitInterests: ["spicy"],
    recentSearches: [], recentRestaurantIds: [], recentItemIds: [], favoriteRestaurantIds: [], favoriteItemIds: [], inferredPreferenceSummary: [],
    lastUpdatedAt: "2026-10-04T00:00:00.000Z",
  };
  assert.equal(anonymousDiscoveryProfileSchema.safeParse(profile).success, true);
  assert.equal(anonymousDiscoveryProfileSchema.safeParse({ ...profile, explicitInterests: ["free-text"] }).success, false);
  assert.equal(parseAnonymousDiscoveryProfile({ ...profile, version: 99 }), null);
  assert.equal(anonymousDiscoveryProfileSchema.safeParse({ ...profile, recentRestaurantIds: Array(21).fill("e526b631-55cb-4a65-998f-0f8a397d91d4") }).success, false);
});

test("successful anonymous transfer clears transferable data and rotates the merge identifier", () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  const before = readAnonymousDiscoveryProfile(storage);
  writeAnonymousDiscoveryProfile({ ...before, favoriteRestaurantIds: ["e526b631-55cb-4a65-998f-0f8a397d91d4"] }, storage);
  assert.equal(clearAnonymousTransferState(storage), true);
  const after = readAnonymousDiscoveryProfile(storage);
  assert.notEqual(after.anonymousVisitorId, before.anonymousVisitorId);
  assert.deepEqual(after.favoriteRestaurantIds, []);
});

test("customer discovery cache namespace is random and never falls back to an account identifier", () => {
  assert.equal(readCustomerDiscoveryCacheKey("eats_customer_cache=9e69bbf3-95a8-4ca2-bf19-7d8a678a0527"), "9e69bbf3-95a8-4ca2-bf19-7d8a678a0527");
  assert.equal(readCustomerDiscoveryCacheKey("eats_customer_cache=account-123"), "anonymous");
});

test("search intent maps only to controlled tags and popularity flags never become taste", () => {
  assert.deepEqual(discoveryTagsFromSearch("spicy pizza"), ["spicy", "pizza"]);
  assert.deepEqual(legacyItemTagsToDiscoveryTags({ isPopular: true, isNew: true, isVeg: true, isSweet: true }), ["vegetarian", "sweet"]);
});

test("context resolves local dayparts and ranking is deterministic, eligible, and diversified", () => {
  assert.equal(DISCOVERY_RANKING_VERSION, "context-v1");
  assert.equal(DISCOVERY_RANKING_WEIGHTS.explicitPreference, 1.3);
  assert.equal(resolveDaypart(7), "breakfast");
  assert.equal(resolveDaypart(18), "evening");
  const context = createDiscoveryContext({ citySlug: "sillanwalieats", now: new Date("2026-10-04T02:00:00.000Z") });
  assert.equal(context.localHour, 7);
  const ranked = rankCandidates([
    { id: "a", restaurantId: "r1", eligible: true, isOpen: true, rating: 5, reviewCount: 1, tags: ["pizza"] },
    { id: "b", restaurantId: "r1", eligible: true, isOpen: true, rating: 5, reviewCount: 30, tags: ["pizza"] },
    { id: "c", restaurantId: "r2", eligible: true, isOpen: false, rating: 4, reviewCount: 30, tags: ["burgers"] },
    { id: "d", restaurantId: "r3", eligible: false, isOpen: true, rating: 5, reviewCount: 100, tags: ["pizza"] },
  ], { daypart: "breakfast", latitudeAvailable: false, explicitPreferences: { pizza: 10 } }, 4, 1);
  assert.equal(ranked.length, 2);
  assert.equal(new Set(ranked.map(({ restaurantId }) => restaurantId)).size, 2);
  assert.ok(ranked[0]?.id === "b" || ranked[0]?.id === "a");
  assert.ok(bayesianQualityScore(5, 1) < bayesianQualityScore(4.5, 40));
});
