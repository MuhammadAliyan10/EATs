import type { Daypart } from "@/lib/discovery/context";
import type { DiscoveryTag } from "@/lib/discovery/taxonomy";

export type PreferenceWeights = Partial<Record<DiscoveryTag, number>>;

export const DISCOVERY_RANKING_VERSION = "context-v1";
export const DISCOVERY_RANKING_WEIGHTS = {
  daypartMatch: 9,
  openNow: 8,
  distanceBase: 8,
  distancePerKm: 1.5,
  popularityLog2: 1.5,
  popularityCap: 8,
  explicitPreference: 1.3,
  longTermPreference: 0.6,
  recentPreference: 0.3,
  preferenceCap: 22,
  exploration: 4,
  favorite: 5,
  qualityPriorCount: 8,
  qualityPriorRating: 3.8,
  qualityScale: 4,
} as const;

export interface RankableCandidate {
  id: string;
  restaurantId: string;
  eligible: boolean;
  isOpen: boolean;
  dayparts?: readonly Daypart[];
  distanceKm?: number | null;
  rating?: number | null;
  reviewCount?: number;
  orderCount?: number;
  isNew?: boolean;
  isFavorite?: boolean;
  tags: readonly DiscoveryTag[];
}

export interface RankingContext {
  daypart: Daypart;
  latitudeAvailable: boolean;
  explicitPreferences?: PreferenceWeights;
  longTermPreferences?: PreferenceWeights;
  recentPreferences?: PreferenceWeights;
}

/** Bayesian average keeps small-sample perfect scores below established quality. */
export function bayesianQualityScore(rating: number | null | undefined, reviewCount = 0): number {
  const count = Number.isFinite(reviewCount) ? Math.max(0, reviewCount) : 0;
  const average = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating ?? 0)) : 0;
  const { qualityPriorCount: priorCount, qualityPriorRating: priorRating, qualityScale } = DISCOVERY_RANKING_WEIGHTS;
  return ((count / (count + priorCount)) * average + (priorCount / (count + priorCount)) * priorRating) * qualityScale;
}

function preferenceScore(tags: readonly DiscoveryTag[], context: RankingContext): number {
  const score = tags.reduce((total, tag) => total
    + Math.min(10, Math.max(0, context.explicitPreferences?.[tag] ?? 0)) * DISCOVERY_RANKING_WEIGHTS.explicitPreference
    + Math.min(10, Math.max(0, context.longTermPreferences?.[tag] ?? 0)) * DISCOVERY_RANKING_WEIGHTS.longTermPreference
    + Math.min(10, Math.max(0, context.recentPreferences?.[tag] ?? 0)) * DISCOVERY_RANKING_WEIGHTS.recentPreference, 0);
  return Math.min(DISCOVERY_RANKING_WEIGHTS.preferenceCap, score);
}

export function scoreCandidate(candidate: RankableCandidate, context: RankingContext): number {
  if (!candidate.eligible) return Number.NEGATIVE_INFINITY;
  const contextScore = candidate.dayparts?.includes(context.daypart) ? DISCOVERY_RANKING_WEIGHTS.daypartMatch : 0;
  const openScore = candidate.isOpen ? DISCOVERY_RANKING_WEIGHTS.openNow : 0;
  const distance = context.latitudeAvailable && Number.isFinite(candidate.distanceKm)
    ? Math.max(0, DISCOVERY_RANKING_WEIGHTS.distanceBase - Math.max(0, candidate.distanceKm ?? 0) * DISCOVERY_RANKING_WEIGHTS.distancePerKm)
    : 0;
  const count = Math.max(0, candidate.orderCount ?? 0);
  const popularity = Math.min(DISCOVERY_RANKING_WEIGHTS.popularityCap, Math.log2(count + 1) * DISCOVERY_RANKING_WEIGHTS.popularityLog2);
  const exploration = candidate.isNew ? DISCOVERY_RANKING_WEIGHTS.exploration : 0;
  const savedSignal = candidate.isFavorite ? DISCOVERY_RANKING_WEIGHTS.favorite : 0;
  return contextScore + openScore + distance + preferenceScore(candidate.tags, context)
    + bayesianQualityScore(candidate.rating, candidate.reviewCount) + popularity + exploration + savedSignal;
}

/** Stable ranking plus a deterministic two-per-restaurant diversity pass. */
export function rankCandidates<T extends RankableCandidate>(
  candidates: readonly T[],
  context: RankingContext,
  limit: number,
  maxPerRestaurant = 2,
): T[] {
  const boundedLimit = Math.max(0, Math.min(100, Math.trunc(limit)));
  const boundedPerRestaurant = Math.max(1, Math.min(10, Math.trunc(maxPerRestaurant)));
  const ranked = candidates
    .filter((candidate) => candidate.eligible)
    .map((candidate) => ({ candidate, score: scoreCandidate(candidate, context) }))
    .sort((left, right) => right.score - left.score
      || left.candidate.id.localeCompare(right.candidate.id));
  const selected: T[] = [];
  const counts = new Map<string, number>();
  for (const { candidate } of ranked) {
    const count = counts.get(candidate.restaurantId) ?? 0;
    if (count >= boundedPerRestaurant) continue;
    selected.push(candidate);
    counts.set(candidate.restaurantId, count + 1);
    if (selected.length === boundedLimit) break;
  }
  return selected;
}
