/** Confidence-aware quality scoring for verified Eats reviews only. */
export const REVIEW_QUALITY = {
  neutralPrior: 3.5,
  priorWeight: 8,
  confidence: { low: 5, established: 10, strong: 20 },
  suppress: { minimumReviews: 20, maximumWeightedRating: 2.5 },
} as const;

export type ReviewConfidence = "none" | "few" | "emerging" | "established" | "strong";

export function getReviewConfidence(reviewCount: number): ReviewConfidence {
  if (!Number.isFinite(reviewCount) || reviewCount <= 0) return "none";
  if (reviewCount >= REVIEW_QUALITY.confidence.strong) return "strong";
  if (reviewCount >= REVIEW_QUALITY.confidence.established) return "established";
  if (reviewCount >= REVIEW_QUALITY.confidence.low) return "emerging";
  return "few";
}

export function getVerifiedQuality(input: {
  rating: number | null | undefined;
  reviewCount: number;
  cityPrior?: number | null;
  platformPrior?: number | null;
}): { rating: number; reviewCount: number; confidence: ReviewConfidence; suppressed: boolean; rankingAdjustment: number } {
  const reviewCount = Number.isFinite(input.reviewCount) ? Math.max(0, Math.floor(input.reviewCount)) : 0;
  const mean = Number(input.rating);
  const hasValidMean = reviewCount > 0 && Number.isFinite(mean) && mean >= 1 && mean <= 5;
  const prior = [input.cityPrior, input.platformPrior, REVIEW_QUALITY.neutralPrior]
    .map(Number).find((value) => Number.isFinite(value) && value >= 1 && value <= 5) ?? REVIEW_QUALITY.neutralPrior;
  const rating = hasValidMean
    ? (reviewCount * mean + REVIEW_QUALITY.priorWeight * prior) / (reviewCount + REVIEW_QUALITY.priorWeight)
    : prior;
  const confidence = getReviewConfidence(reviewCount);
  const suppressed = reviewCount >= REVIEW_QUALITY.suppress.minimumReviews && rating < REVIEW_QUALITY.suppress.maximumWeightedRating;
  const evidenceWeight = reviewCount >= 20 ? 1 : reviewCount >= 10 ? 0.7 : reviewCount >= 5 ? 0.4 : 0.1;
  // Bounded contribution, further scaled by the feed's quality weight.
  const rankingAdjustment = reviewCount === 0 ? 0 : Math.max(-0.4, Math.min(0.4, ((rating - prior) / 2.5) * evidenceWeight * 0.4));
  return { rating, reviewCount, confidence, suppressed, rankingAdjustment };
}
