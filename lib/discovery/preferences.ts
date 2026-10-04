import type { DiscoveryTag } from "@/lib/discovery/taxonomy";

export const DISCOVERY_SIGNAL_WEIGHTS = {
  restaurantView: 1,
  itemView: 1,
  search: 0.5,
  addToCart: 2,
  favorite: 3,
  completedOrder: 5,
  recentHalfLifeDays: 14,
  longTermHalfLifeDays: 90,
  maxStoredWeight: 100,
  maxBatchWeight: 30,
  minRepeatSignalMinutes: 60,
} as const;

export type PreferenceHorizon = "recent" | "long_term";
export type PreferenceDeltas = Map<DiscoveryTag, number>;

export function addPreferenceSignal(
  deltas: PreferenceDeltas,
  tag: DiscoveryTag,
  weight: number,
): void {
  if (!Number.isFinite(weight) || weight <= 0) return;
  deltas.set(tag, Math.min(
    DISCOVERY_SIGNAL_WEIGHTS.maxBatchWeight,
    (deltas.get(tag) ?? 0) + weight,
  ));
}

export function decayPreferenceWeight(
  weight: number,
  lastSignalAt: Date,
  horizon: PreferenceHorizon,
  now = new Date(),
): number {
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(lastSignalAt.getTime())) return 0;
  const halfLifeDays = horizon === "recent"
    ? DISCOVERY_SIGNAL_WEIGHTS.recentHalfLifeDays
    : DISCOVERY_SIGNAL_WEIGHTS.longTermHalfLifeDays;
  const ageDays = Math.max(0, (now.getTime() - lastSignalAt.getTime()) / 86_400_000);
  return Math.min(10, (weight / 10) * Math.pow(0.5, ageDays / halfLifeDays));
}

export function preferenceSignalRows(
  customerAccountId: string,
  signals: ReadonlyMap<PreferenceHorizon, PreferenceDeltas>,
  now: Date,
) {
  return [...signals].flatMap(([horizon, deltas]) => [...deltas].map(([tagSlug, weight]) => ({
    customerAccountId,
    tagSlug,
    horizon,
    weight: Math.min(DISCOVERY_SIGNAL_WEIGHTS.maxBatchWeight, weight),
    lastSignalAt: now,
  })));
}
