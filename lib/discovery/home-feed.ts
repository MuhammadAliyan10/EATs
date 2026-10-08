import type { Daypart } from "@/lib/discovery/context";
import { foodFeatureLabel, foodFeaturesFromStoredTags, foodFeaturesFromText, type FoodFeature } from "@/lib/discovery/food-features";
import { getVerifiedQuality } from "@/lib/reviews/quality";

export const HOME_FEED_CONFIG = {
  version: "home-feed-v1",
  candidateLimit: 200,
  sectionLimit: 7,
  sectionItemLimit: 8,
  minimumSectionItems: 3,
  maxItemsPerRestaurant: 2,
  signalWeights: { repeatOrder: 15, completedOrder: 10, cart: 7, favorite: 6, itemView: 3, search: 3, restaurantView: 1.5, impression: 0.1 } as const,
  recency: [{ days: 7, multiplier: 1 }, { days: 30, multiplier: 0.8 }, { days: 90, multiplier: 0.5 }, { days: Infinity, multiplier: 0.25 }] as const,
  score: { taste: 2.4, explicitTaste: 9, category: 2, time: 7, popularity: 1.5, popularityCap: 7, quality: 4, semantic: 1.2, freshness: 3, unseenRestaurant: 4, favorite: 4, budget: 3, seenPenalty: 10, variety: 0.25 } as const,
} as const;

export type HomeFeedSectionType = "time_based" | "personal_taste" | "unseen_restaurants" | "popular" | "budget" | "new" | "complementary" | "exploration";
export interface TasteSignal { features: readonly FoodFeature[]; kind: keyof typeof HOME_FEED_CONFIG.signalWeights; occurredAt: Date; count?: number; }
export interface TasteProfile { weights: Partial<Record<FoodFeature, number>>; evidenceCount: number; confidence: "low" | "medium" | "high"; topFeatures: FoodFeature[]; budget: number | null; triedRestaurantIds: ReadonlySet<string>; favoriteItemIds: ReadonlySet<string>; favoriteRestaurantIds: ReadonlySet<string>; seenItemIds: ReadonlySet<string>; repeatedImpressionItemIds: ReadonlySet<string>; complementaryFeatures: readonly FoodFeature[]; preferenceVersion: string; now: Date; }
export interface HomeFeedCandidate {
  id: string;
  restaurantId: string;
  restaurantName: string;
  itemName: string;
  features: readonly FoodFeature[];
  categoryName: string;
  price: number;
  orderCount: number;
  rating: number | null;
  reviewCount: number;
  cityRatingPrior?: number | null;
  platformRatingPrior?: number | null;
  semanticScore?: number;
  isOpen: boolean;
  isAvailable: boolean;
  isNewRestaurant: boolean;
  distanceKm?: number | null;
  updatedAt: Date | null;
  payload: unknown;
}
export interface HomeFeedDeal { id: string; restaurantId: string; name: string; description: string | null; composition: string; price: number; originalPrice: number; isOpen: boolean; canOrder: boolean; tags: readonly string[]; }
export interface HomeFeedSection<T> { id: HomeFeedSectionType; title: string; reasonLabel?: string; items: T[]; }
export interface HomeFeedDTO<T> { epoch: string; daypart: Daypart; sections: HomeFeedSection<T>[]; itemCount: number; candidateCount: number; }

export function recencyMultiplier(ageDays: number): number {
  const age = Math.max(0, Number.isFinite(ageDays) ? ageDays : Infinity);
  return HOME_FEED_CONFIG.recency.find(({ days }) => age <= days)?.multiplier ?? 0.25;
}

export function buildTasteProfile(input: {
  signals: readonly TasteSignal[];
  explicitFeatures?: readonly FoodFeature[];
  now: Date;
  budgetOrderTotals?: readonly number[];
  triedRestaurantIds?: ReadonlySet<string>;
  favoriteItemIds?: ReadonlySet<string>;
  seenItemIds?: ReadonlySet<string>;
  favoriteRestaurantIds?: ReadonlySet<string>;
  complementaryFeatures?: readonly FoodFeature[];
  repeatedImpressionItemIds?: ReadonlySet<string>;
  preferenceVersion?: string;
}): TasteProfile {
  const weights: Partial<Record<FoodFeature, number>> = {};
  let evidenceCount = new Set(input.explicitFeatures ?? []).size * 3;
  for (const signal of input.signals) {
    const ageDays = (input.now.getTime() - signal.occurredAt.getTime()) / 86_400_000;
    const multiplier = recencyMultiplier(ageDays);
    const strength = HOME_FEED_CONFIG.signalWeights[signal.kind] * Math.max(1, signal.count ?? 1) * multiplier;
    if (strength <= 0) continue;
    evidenceCount += Math.max(0.1, HOME_FEED_CONFIG.signalWeights[signal.kind] / 5) * Math.max(1, signal.count ?? 1);
    for (const feature of new Set(signal.features)) weights[feature] = Math.min(60, (weights[feature] ?? 0) + strength);
  }
  for (const feature of new Set(input.explicitFeatures ?? [])) weights[feature] = Math.min(60, (weights[feature] ?? 0) + HOME_FEED_CONFIG.score.explicitTaste);
  const topFeatures = Object.entries(weights).filter((entry): entry is [FoodFeature, number] => Number(entry[1]) >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([feature]) => feature);
  const validBudgets = (input.budgetOrderTotals ?? []).filter((total) => Number.isFinite(total) && total > 0).sort((a, b) => a - b);
  const median = validBudgets.length ? validBudgets[Math.floor((validBudgets.length - 1) / 2)] ?? null : null;
  return {
    weights,
    evidenceCount,
    confidence: evidenceCount >= 8 ? "high" : evidenceCount >= 3 ? "medium" : "low",
    topFeatures,
    budget: median,
    triedRestaurantIds: input.triedRestaurantIds ?? new Set(),
    favoriteItemIds: input.favoriteItemIds ?? new Set(),
    favoriteRestaurantIds: input.favoriteRestaurantIds ?? new Set(),
    seenItemIds: input.seenItemIds ?? new Set(),
    repeatedImpressionItemIds: input.repeatedImpressionItemIds ?? new Set(),
    complementaryFeatures: input.complementaryFeatures ?? [],
    preferenceVersion: input.preferenceVersion ?? "cold-start",
    now: input.now ?? input.signals[0]?.occurredAt ?? new Date(),
  };
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  return result >>> 0;
}

export function createHomeFeedEpoch(input: { actorKey: string; citySlug: string; localDate: string; daypart: Daypart; preferenceVersion: string; catalogVersion?: string }): string {
  const seed = [input.actorKey, input.citySlug, input.localDate, input.daypart, input.preferenceVersion, input.catalogVersion ?? "catalog"].join(":");
  return `${HOME_FEED_CONFIG.version}:${hash(seed).toString(36)}`;
}

export function scoreHomeFeedCandidate(candidate: HomeFeedCandidate, profile: TasteProfile, daypart: Daypart, epoch: string): number {
  if (!candidate.isAvailable || !candidate.isOpen) return Number.NEGATIVE_INFINITY;
  const quality = getVerifiedQuality({ rating: candidate.rating, reviewCount: candidate.reviewCount, cityPrior: candidate.cityRatingPrior, platformPrior: candidate.platformRatingPrior });
  if (quality.suppressed) return Number.NEGATIVE_INFINITY;
  const { score } = HOME_FEED_CONFIG;
  const matchedWeights = candidate.features.map((feature) => Math.min(8, profile.weights[feature] ?? 0)).filter((weight) => weight > 0).sort((a, b) => b - a);
  const taste = (matchedWeights[0] ?? 0) + matchedWeights.slice(1).reduce((sum, weight) => sum + weight * 0.25, 0);
  const categoryAffinity = foodFeaturesFromText(candidate.categoryName).reduce((sum, feature) => sum + Math.min(8, profile.weights[feature] ?? 0), 0) * HOME_FEED_CONFIG.score.category;
  const categoryFeature = candidate.features.includes(daypart) ? score.time : 0;
  const popularity = Math.min(score.popularityCap, Math.log2(Math.max(0, candidate.orderCount) + 1) * score.popularity);
  const rating = quality.rankingAdjustment * score.quality;
  // Semantic relevance is deliberately capped and only adds a small boost;
  // structured taste, verified quality, availability, and diversity remain primary.
  const semantic = Math.min(1, Math.max(0, candidate.semanticScore ?? 0)) * score.semantic;
  const budget = profile.budget === null ? 0 : Math.abs(candidate.price - profile.budget) <= profile.budget * 0.3 ? score.budget : candidate.price < profile.budget ? score.budget * 0.45 : 0;
  const distance = Number.isFinite(candidate.distanceKm) ? Math.max(0, 5 - Math.max(0, candidate.distanceKm ?? 0) * 0.5) : 0;
  const freshnessDays = candidate.updatedAt ? Math.max(0, (profile.now.getTime() - candidate.updatedAt.getTime()) / 86_400_000) : Infinity;
  const freshness = candidate.isNewRestaurant ? score.freshness : freshnessDays <= 14 ? score.freshness * 0.4 : 0;
  // A visibility-only impression is too weak to unlock a large exploration
  // boost by itself. Require at least modest intent before rewarding novelty.
  const unseen = !profile.triedRestaurantIds.has(candidate.restaurantId) && taste >= 1 ? score.unseenRestaurant : 0;
  const favorite = profile.favoriteItemIds.has(candidate.id) || profile.favoriteRestaurantIds.has(candidate.restaurantId) ? score.favorite : 0;
  const seen = profile.seenItemIds.has(candidate.id) || profile.repeatedImpressionItemIds.has(candidate.id) ? score.seenPenalty : 0;
  const tieBreak = (hash(`${epoch}:${candidate.id}`) % 1000) / 1000 * score.variety;
  return taste * score.taste + categoryAffinity + categoryFeature + popularity + rating + semantic + budget + freshness + distance + unseen + favorite - seen + tieBreak;
}

const TIME_TITLES: Record<Daypart, readonly string[]> = {
  breakfast: ["Breakfast for you", "A good start to the day", "Morning favourites"],
  lunch: ["Lunch right now", "Good picks for lunch", "Quick lunch ideas"],
  evening: ["Something for the evening", "Tea-time picks", "Evening bites"],
  dinner: ["Dinner tonight", "Good picks for dinner", "Make tonight tasty"],
  late_night: ["Still hungry?", "Late-night cravings", "Open late, ready to order"],
};
const TASTE_TITLES: readonly string[] = ["Because you like {taste}", "More {taste} picks for you", "A little more {taste}"];

function stableTitle(options: readonly string[], epoch: string, type: string): string {
  return options[hash(`${epoch}:${type}`) % options.length] ?? options[0] ?? "Food to discover";
}

export function buildHomeFeed<T extends HomeFeedCandidate>(input: {
  candidates: readonly T[];
  profile: TasteProfile;
  daypart: Daypart;
  epoch: string;
  hasReliableOrderHistory?: boolean;
  limit?: number;
}): HomeFeedDTO<T> {
  const eligible = input.candidates.filter((item) => item.isAvailable && item.isOpen);
  const score = (item: T) => scoreHomeFeedCandidate(item, input.profile, input.daypart, input.epoch);
  const ranked = [...eligible].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  const used = new Set<string>();
  const sections: HomeFeedSection<T>[] = [];
  const addSection = (id: HomeFeedSectionType, title: string, pool: readonly T[], reasonLabel?: string, minimum: number = HOME_FEED_CONFIG.minimumSectionItems) => {
    if (sections.length >= (input.limit ?? HOME_FEED_CONFIG.sectionLimit)) return;
    const counts = new Map<string, number>();
    const selected: T[] = [];
    for (const item of pool) {
      if (used.has(item.id) || !Number.isFinite(score(item))) continue;
      const count = counts.get(item.restaurantId) ?? 0;
      if (count >= HOME_FEED_CONFIG.maxItemsPerRestaurant) continue;
      selected.push(item);
      used.add(item.id);
      counts.set(item.restaurantId, count + 1);
      if (selected.length >= HOME_FEED_CONFIG.sectionItemLimit) break;
    }
    if (selected.length >= minimum) sections.push({ id, title, ...(reasonLabel ? { reasonLabel } : {}), items: selected });
    else for (const item of selected) used.delete(item.id);
  };

  const timeFeature: FoodFeature = input.daypart;
  const timeItems = ranked.filter((item) => item.features.includes(timeFeature));
  addSection("time_based", stableTitle(TIME_TITLES[input.daypart], input.epoch, "time"), timeItems.length >= 3 ? timeItems : ranked, undefined, Math.min(HOME_FEED_CONFIG.minimumSectionItems, ranked.length));

  const dominant = input.profile.topFeatures[0];
  if (dominant && input.profile.confidence !== "low") {
    const matches = ranked.filter((item) => item.features.includes(dominant));
    addSection("personal_taste", stableTitle(TASTE_TITLES, input.epoch, "taste").replace("{taste}", foodFeatureLabel(dominant)), matches, `Matches ${foodFeatureLabel(dominant)}`);
  }

  const unseenItems = ranked.filter((item) => !input.profile.triedRestaurantIds.has(item.restaurantId) && item.features.some((feature) => (input.profile.weights[feature] ?? 0) >= 2));
  if (unseenItems.length >= HOME_FEED_CONFIG.minimumSectionItems) {
    const titles = input.hasReliableOrderHistory
      ? ["From places you haven't tried", "Discover somewhere new", "New places matching your taste"]
      : ["Places to discover", "Worth a look today", "Find a local favourite"];
    addSection("unseen_restaurants", stableTitle(titles, input.epoch, "unseen"), unseenItems, input.hasReliableOrderHistory ? "From a place you have not ordered from" : "A relevant place to discover");
  }

  const complementary = input.profile.complementaryFeatures.length
    ? ranked.filter((item) => item.features.some((feature) => input.profile.complementaryFeatures.includes(feature)))
    : [];
  if (complementary.length >= HOME_FEED_CONFIG.minimumSectionItems) addSection("complementary", stableTitle(["Something to go with it", "Round out your order", "Try a tasty side"], input.epoch, "complementary"), complementary);

  const popular = ranked.filter((item) => item.orderCount > 0).sort((a, b) => b.orderCount - a.orderCount || score(b) - score(a));
  if (popular.length >= HOME_FEED_CONFIG.minimumSectionItems) addSection("popular", stableTitle(["Popular in your city", `Popular ${input.daypart === "late_night" ? "late tonight" : "right now"}`, "Local favourites"], input.epoch, "popular"), popular);

  const newItems = ranked.filter((item) => item.isNewRestaurant);
  if (newItems.length >= HOME_FEED_CONFIG.minimumSectionItems) addSection("new", stableTitle(["New places to try", "New on Eats", "Fresh local finds"], input.epoch, "new"), newItems);

  if (input.profile.budget !== null) {
    const ceiling = Math.ceil(input.profile.budget / 100) * 100;
    const budgetItems = ranked.filter((item) => item.price <= ceiling).sort((a, b) => score(b) - score(a));
    if (budgetItems.length >= HOME_FEED_CONFIG.minimumSectionItems) addSection("budget", `Good picks under Rs ${ceiling.toLocaleString()}`, budgetItems);
  } else {
    const lower = ranked.filter((item) => item.price <= 500);
    if (lower.length >= HOME_FEED_CONFIG.minimumSectionItems) addSection("budget", "Good picks under Rs 500", lower);
  }

  if (sections.length < (input.limit ?? HOME_FEED_CONFIG.sectionLimit)) {
    addSection("exploration", stableTitle(["Try something different", "A few new favourites", "Worth a look today"], input.epoch, "exploration"), ranked);
  }
  return { epoch: input.epoch, daypart: input.daypart, sections, itemCount: used.size, candidateCount: eligible.length };
}

export function rankHomeDeals<T extends HomeFeedDeal>(input: { deals: readonly T[]; profile: TasteProfile; epoch: string; limit?: number }): { dealIds: string[]; title: string } {
  const { score } = HOME_FEED_CONFIG;
  const candidates = input.deals.filter((deal) => deal.isOpen && deal.canOrder).map((deal) => {
    const features = [...new Set([...foodFeaturesFromStoredTags(deal.tags), ...foodFeaturesFromText(deal.name, deal.description, deal.composition)])];
    const taste = features.reduce((sum, feature) => sum + Math.min(8, input.profile.weights[feature] ?? 0), 0);
    const budget = input.profile.budget === null ? 0 : deal.price <= input.profile.budget ? score.budget : deal.price <= input.profile.budget * 1.3 ? score.budget * 0.4 : 0;
    const savings = deal.originalPrice > 0 ? Math.min(4, Math.max(0, (deal.originalPrice - deal.price) / deal.originalPrice * 8)) : 0;
    const novelty = input.profile.triedRestaurantIds.has(deal.restaurantId) ? 0 : score.unseenRestaurant * 0.5;
    const stable = (hash(`${input.epoch}:deal:${deal.id}`) % 1000) / 1000 * score.variety;
    return { deal, score: taste * score.taste + budget + savings + novelty + stable };
  }).sort((a, b) => b.score - a.score || a.deal.id.localeCompare(b.deal.id));
  const selected: T[] = [], counts = new Map<string, number>();
  for (const { deal } of candidates) {
    const restaurantCount = counts.get(deal.restaurantId) ?? 0;
    if (restaurantCount >= HOME_FEED_CONFIG.maxItemsPerRestaurant) continue;
    selected.push(deal);
    counts.set(deal.restaurantId, restaurantCount + 1);
    if (selected.length >= (input.limit ?? 6)) break;
  }
  const personalized = input.profile.confidence !== "low" && candidates.some(({ score: value }) => value > score.budget);
  return {
    dealIds: selected.map(({ id }) => id),
    title: personalized
      ? stableTitle(["Deals picked for you", "Good food, better prices", "Offers that match your taste"], input.epoch, "deals")
      : stableTitle(["Deals worth checking", "Current offers you can order", "Good food, better prices"], input.epoch, "deals"),
  };
}
