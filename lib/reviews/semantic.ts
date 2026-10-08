import { FOOD_VECTOR_DIMENSIONS } from "@/lib/discovery/food-features";

export function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  if (left.length !== right.length || left.length === 0) return 0;
  let dot = 0, leftNorm = 0, rightNorm = 0;
  for (let index = 0; index < left.length; index++) {
    const a = left[index] ?? 0, b = right[index] ?? 0;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (!leftNorm || !rightNorm) return 0;
  return Math.max(-1, Math.min(1, dot / Math.sqrt(leftNorm * rightNorm)));
}

export function weightedTasteVector(rows: readonly { vector: readonly number[]; weight: number }[]): number[] | null {
  const validRows = rows.filter(({ vector, weight }) => vector.length === FOOD_VECTOR_DIMENSIONS && Number.isFinite(weight) && weight > 0 && vector.every(Number.isFinite));
  if (!validRows.length) return null;
  const sum = Array.from({ length: FOOD_VECTOR_DIMENSIONS }, () => 0);
  for (const row of validRows) for (let index = 0; index < FOOD_VECTOR_DIMENSIONS; index++) sum[index] = (sum[index] ?? 0) + (row.vector[index] ?? 0) * row.weight;
  const norm = Math.sqrt(sum.reduce((total, value) => total + value * value, 0));
  return norm ? sum.map((value) => value / norm) : null;
}

/** Converts cosine similarity into a confidence-bounded boost in the range 0–1. */
export function semanticScore(similarity: number, evidenceCount: number): number {
  if (!Number.isFinite(similarity) || evidenceCount < 2) return 0;
  const confidence = Math.min(1, Math.max(0, (evidenceCount - 1) / 4));
  return Math.max(0, Math.min(1, (similarity + 1) / 2)) * confidence;
}
