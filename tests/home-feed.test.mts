import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { createDiscoveryContext, resolveDaypart } from "../lib/discovery/context.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { buildHomeFeed, buildTasteProfile, createHomeFeedEpoch, recencyMultiplier, scoreHomeFeedCandidate } from "../lib/discovery/home-feed.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { getVerifiedQuality } from "../lib/reviews/quality.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { cosineSimilarity, semanticScore, weightedTasteVector } from "../lib/reviews/semantic.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { selectDecisionPicks } from "../lib/discovery/decision-picks.ts";
// @ts-expect-error Node's strip-types test runner needs explicit .ts extensions.
import { FOOD_FEATURES, FOOD_VECTOR_DIMENSIONS, foodFeaturesFromText, foodTasteVector, FOOD_VECTOR_SOURCE_WEIGHTS } from "../lib/discovery/food-features.ts";

const now = new Date("2026-10-08T15:00:00.000Z");
function candidate(id: string, restaurantId: string, fields: Record<string, unknown> = {}) {
  return {
    id, restaurantId, restaurantName: restaurantId, itemName: id,
    features: ["chicken", "burger"] as const, categoryName: "Burger", price: 500,
    orderCount: 8, rating: 4.6, reviewCount: 30, isOpen: true, isAvailable: true,
    isNewRestaurant: false, updatedAt: now, payload: { id }, ...fields,
  };
}

test("dayparts use Asia/Karachi boundaries and local dates", () => {
  assert.equal(resolveDaypart(4), "late_night");
  assert.equal(resolveDaypart(5), "breakfast");
  assert.equal(resolveDaypart(10), "breakfast");
  assert.equal(resolveDaypart(11), "lunch");
  assert.equal(resolveDaypart(15), "lunch");
  assert.equal(resolveDaypart(16), "evening");
  assert.equal(resolveDaypart(18), "evening");
  assert.equal(resolveDaypart(19), "dinner");
  assert.equal(resolveDaypart(23), "dinner");
  assert.equal(resolveDaypart(0), "late_night");
  const context = createDiscoveryContext({ citySlug: "sillanwali", now, timezone: "Asia/Karachi" });
  assert.equal(context.localHour, 20);
  assert.equal(context.daypart, "dinner");
  assert.equal(context.localDate, "2026-10-08");
});

test("recency decay uses the configured buckets", () => {
  assert.equal(recencyMultiplier(0), 1);
  assert.equal(recencyMultiplier(7), 1);
  assert.equal(recencyMultiplier(8), 0.8);
  assert.equal(recencyMultiplier(30), 0.8);
  assert.equal(recencyMultiplier(31), 0.5);
  assert.equal(recencyMultiplier(90), 0.5);
  assert.equal(recencyMultiplier(91), 0.25);
});

test("feed epochs are stable within a preference/daypart version and rotate when context changes", () => {
  const base = { actorKey: "visitor-1", citySlug: "sillanwali", localDate: "2026-10-08", daypart: "dinner" as const, preferenceVersion: "burger:150" };
  const epoch = createHomeFeedEpoch(base);
  assert.match(epoch, /^home-feed-v1:[a-z0-9]+$/);
  assert.equal(createHomeFeedEpoch(base), epoch);
  assert.notEqual(createHomeFeedEpoch({ ...base, daypart: "lunch" }), epoch);
  assert.notEqual(createHomeFeedEpoch({ ...base, preferenceVersion: "burger:160" }), epoch);
  assert.notEqual(createHomeFeedEpoch({ ...base, catalogVersion: "updated-availability" }), epoch);
});

test("one weak click remains low confidence while repeated orders create strong taste affinity", () => {
  const single = buildTasteProfile({ signals: [{ features: ["chicken"], kind: "itemView", occurredAt: now }], now });
  assert.equal(single.confidence, "low");
  const repeated = buildTasteProfile({ signals: [1, 2, 3].map(() => ({ features: ["chicken" as const], kind: "repeatOrder" as const, occurredAt: now })), now });
  const chicken = candidate("chicken", "r1", { features: ["chicken"] as const });
  const unrelated = candidate("sweet", "r2", { features: ["sweet"] as const });
  assert.ok(scoreHomeFeedCandidate(chicken, repeated, "dinner", "epoch") > scoreHomeFeedCandidate(unrelated, repeated, "dinner", "epoch"));
  assert.equal(repeated.confidence, "high");
});

test("repeated behavior outweighs the initial explicit taste seed", () => {
  const profile = buildTasteProfile({
    explicitFeatures: ["pizza"],
    signals: [1, 2, 3].map(() => ({ features: ["desi" as const], kind: "repeatOrder" as const, occurredAt: now })),
    now,
  });
  assert.ok((profile.weights.desi ?? 0) > (profile.weights.pizza ?? 0));
});

test("anonymous discovery copy avoids claiming a restaurant is untried without order history", () => {
  const profile = buildTasteProfile({ explicitFeatures: ["chicken"], signals: [], now });
  const candidates = Array.from({ length: 30 }, (_, index) => candidate(`pick-${index}`, `restaurant-${index}`, { features: ["chicken"] as const }));
  const feed = buildHomeFeed({ candidates, profile, daypart: "dinner", epoch: "anon", hasReliableOrderHistory: false });
  const discovery = feed.sections.find(({ id }) => id === "unseen_restaurants");
  assert.ok(discovery);
  assert.doesNotMatch(discovery.title, /haven't tried/i);
  assert.match(discovery.reasonLabel ?? "", /discover/i);
});

test("a single impression is weak evidence and repeated unengaged impressions suppress that exact item", () => {
  const impressed = buildTasteProfile({ signals: [{ features: ["chicken"], kind: "impression", occurredAt: now }], now });
  const baseline = buildTasteProfile({ signals: [], now });
  const item = candidate("visible", "r1", { features: ["chicken"] as const });
  assert.equal(impressed.confidence, "low");
  const impressionLift = scoreHomeFeedCandidate(item, impressed, "dinner", "epoch") - scoreHomeFeedCandidate(item, baseline, "dinner", "epoch");
  assert.ok(impressionLift >= 0 && impressionLift < 1, `single impression changed score by ${impressionLift}`);
  const repeated = buildTasteProfile({ signals: [], now, repeatedImpressionItemIds: new Set(["visible"]) });
  assert.ok(scoreHomeFeedCandidate(item, repeated, "dinner", "epoch") < scoreHomeFeedCandidate(item, baseline, "dinner", "epoch"));
});

test("cold start returns useful items, while unavailable items and closed restaurants are excluded", () => {
  const profile = buildTasteProfile({ signals: [], now });
  const feed = buildHomeFeed({
    candidates: [candidate("a", "r1"), candidate("b", "r2"), candidate("c", "r3"), candidate("sold-out", "r4", { isAvailable: false }), candidate("closed", "r5", { isOpen: false })],
    profile, daypart: "dinner", epoch: "cold-start",
  });
  assert.ok(feed.sections.length >= 1);
  assert.equal(feed.sections[0]?.id, "time_based");
  assert.equal(feed.sections[0]?.items.length, 3);
  assert.equal(feed.itemCount, 3);
  assert.equal(feed.candidateCount, 3);
});

test("rows cap restaurant concentration, avoid duplicate items, and give unseen relevant restaurants exposure", () => {
  const profile = buildTasteProfile({
    signals: [{ features: ["chicken", "burger"], kind: "repeatOrder", occurredAt: now }],
    triedRestaurantIds: new Set(["known"]), now,
  });
  const candidates = [
    ...Array.from({ length: 8 }, (_, index) => candidate(`known-${index}`, "known")),
    ...Array.from({ length: 8 }, (_, index) => candidate(`new-${index}`, "new-place")),
    ...Array.from({ length: 8 }, (_, index) => candidate(`other-${index}`, `other-${index}`)),
  ];
  const feed = buildHomeFeed({ candidates, profile, daypart: "dinner", epoch: "stable" });
  const shownIds = feed.sections.flatMap(({ items }) => items.map(({ id }) => id));
  assert.equal(new Set(shownIds).size, shownIds.length);
  for (const section of feed.sections) {
    const counts = new Map<string, number>();
    for (const item of section.items) counts.set(item.restaurantId, (counts.get(item.restaurantId) ?? 0) + 1);
    assert.ok(Math.max(...counts.values()) <= 2);
  }
  assert.ok(feed.sections.some(({ items }) => items.some(({ restaurantId }) => restaurantId === "new-place")));
});

test("small candidate supply produces one coherent row without empty sections", () => {
  const profile = buildTasteProfile({ signals: [], now });
  const feed = buildHomeFeed({ candidates: [candidate("only-1", "r1"), candidate("only-2", "r2")], profile, daypart: "dinner", epoch: "small" });
  assert.equal(feed.sections.length, 1);
  assert.equal(feed.sections[0]?.items.length, 2);
  assert.equal(feed.sections[0]?.id, "time_based");
});

test("verified quality is confidence weighted, neutral for new items, and suppresses sustained poor evidence", () => {
  const newItem = getVerifiedQuality({ rating: null, reviewCount: 0 });
  const onePerfectReview = getVerifiedQuality({ rating: 5, reviewCount: 1 });
  const largeGoodSample = getVerifiedQuality({ rating: 4.7, reviewCount: 300, cityPrior: 3.8 });
  const sustainedPoor = getVerifiedQuality({ rating: 1.5, reviewCount: 30, cityPrior: 3.8 });
  assert.equal(newItem.rating, 3.5);
  assert.equal(newItem.rankingAdjustment, 0);
  assert.ok(largeGoodSample.rating > onePerfectReview.rating);
  assert.equal(sustainedPoor.suppressed, true);
  assert.ok(sustainedPoor.rankingAdjustment < 0);
});

test("controlled food vectors are stable, fixed-size, and price independent", () => {
  assert.equal(FOOD_VECTOR_DIMENSIONS, FOOD_FEATURES.length);
  assert.ok(FOOD_VECTOR_DIMENSIONS >= 50 && FOOD_VECTOR_DIMENSIONS <= 100);
  const sources = { title: "Chicken Cheese Burger", category: "Burgers", description: "Crispy chicken with cheese", explicitTags: ["spicy"] };
  const vector = foodTasteVector(sources);
  assert.equal(vector.length, FOOD_VECTOR_DIMENSIONS);
  assert.deepEqual(foodTasteVector(sources), vector);
  assert.deepEqual(foodTasteVector({ ...sources }), vector); // A price-only update changes no vector inputs.
  assert.notDeepEqual(foodTasteVector({ ...sources, title: "Beef Biryani" }), vector);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.explicitTag, 1);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.category, 0.8);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.title, 0.75);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.description, 0.4);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.variant, 0.3);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.addOn, 0.3);
  assert.equal(FOOD_VECTOR_SOURCE_WEIGHTS.restaurant, 0.15);
});

test("food synonyms and related concepts produce useful local semantic matches", () => {
  const cheeseBurger = foodTasteVector({ title: "Cheese Burger", category: "Burger" });
  const cheesePizza = foodTasteVector({ title: "Cheese Pizza", category: "Pizza" });
  const sweetLassi = foodTasteVector({ title: "Sweet Lassi", category: "Drinks" });
  assert.ok(cosineSimilarity(cheeseBurger, cheesePizza) > cosineSimilarity(cheeseBurger, sweetLassi));

  const chickenCheeseTaste = weightedTasteVector([
    { vector: foodTasteVector({ title: "Chicken Cheese Burger" }), weight: 10 },
    { vector: foodTasteVector({ title: "Loaded Cheese Fries" }), weight: 7 },
  ]);
  const chickenAlfredo = foodTasteVector({ title: "Chicken Alfredo", description: "Creamy pasta with cheese" });
  assert.ok(chickenCheeseTaste);
  assert.ok(cosineSimilarity(chickenCheeseTaste, chickenAlfredo) > 0.25);

  const spicyTaste = foodTasteVector({ title: "Chilli Chicken" });
  assert.ok(cosineSimilarity(spicyTaste, foodTasteVector({ title: "Peri Peri Wings" })) > cosineSimilarity(spicyTaste, sweetLassi));
  assert.ok(foodFeaturesFromText("nashta").includes("breakfast"));
  assert.ok(foodFeaturesFromText("meetha").includes("sweet"));
  assert.ok(foodFeaturesFromText("meetha").includes("dessert"));
  assert.ok(foodFeaturesFromText("chilli").includes("spicy"));
});

test("taste vectors normalize and cosine similarity gives bounded confidence", () => {
  const chickenCheese = foodTasteVector({ title: "Chicken Cheese Burger" });
  const creamyPasta = foodTasteVector({ title: "Creamy Cheese Pasta" });
  const unrelated = foodTasteVector({ title: "Sweet Lassi" });
  const taste = weightedTasteVector([{ vector: chickenCheese, weight: 10 }, { vector: creamyPasta, weight: 4 }]);
  assert.ok(taste);
  assert.ok(cosineSimilarity(taste, creamyPasta) > cosineSimilarity(taste, unrelated));
  assert.equal(semanticScore(0.7, 1), 0);
  assert.ok(semanticScore(0.7, 2) < semanticScore(0.7, 6));
  assert.ok(semanticScore(-0.99, 6) >= 0);
  assert.equal(weightedTasteVector([{ vector: [1, 2], weight: 1 }]), null);
});

test("Can't decide reuses eligible ranked candidates, honors intent and budget, and diversifies restaurants", () => {
  const candidates = [
    { id: "spicy-1", restaurantId: "r1", price: 450, features: ["spicy", "chicken"], available: true },
    { id: "spicy-2", restaurantId: "r1", price: 600, features: ["spicy"], available: true },
    { id: "spicy-3", restaurantId: "r2", price: 500, features: ["spicy"], available: true },
    { id: "other", restaurantId: "r3", price: 480, features: ["sweet"], available: true },
    { id: "unavailable", restaurantId: "r4", price: 200, features: ["spicy"], available: false },
  ];
  const result = selectDecisionPicks(candidates, { intent: "spicy", budget: 500 });
  assert.equal(result.length, 3);
  assert.deepEqual(result.map(({ id }) => id), ["spicy-1", "spicy-3", "other"]);
  assert.ok(result.every(({ price, available }) => price <= 500 && available));
});

test("Can't decide Show another excludes prior picks and Surprise me keeps two relevant choices", () => {
  const candidates = [
    { id: "match-1", restaurantId: "r1", price: 450, features: ["spicy"], available: true },
    { id: "match-2", restaurantId: "r2", price: 500, features: ["spicy"], available: true },
    { id: "explore", restaurantId: "r3", price: 550, features: ["sweet"], available: true },
    { id: "more", restaurantId: "r4", price: 550, features: ["chicken"], available: true },
  ];
  const picks = selectDecisionPicks(candidates, { intent: "spicy", surprise: true, exploratoryIds: new Set(["explore"]) });
  assert.equal(picks.length, 3);
  assert.deepEqual(picks.map(({ id }) => id), ["match-1", "match-2", "explore"]);
  const next = selectDecisionPicks(candidates, { excludedIds: new Set(picks.map(({ id }) => id)) });
  assert.deepEqual(next.map(({ id }) => id), ["more"]);
});
