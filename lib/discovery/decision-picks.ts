export interface DecisionCandidate {
  id: string;
  restaurantId: string;
  price: number;
  features: readonly string[];
  available: boolean;
}

export interface DecisionPickOptions {
  intent?: string | null;
  budget?: number | null;
  excludedIds?: ReadonlySet<string>;
  exploratoryIds?: ReadonlySet<string>;
  surprise?: boolean;
  limit?: number;
}

export const DECISION_BUDGETS = [
  { label: "Under Rs 500", max: 500 },
  { label: "Rs 500–1,000", max: 1_000 },
  { label: "No preference", max: null },
] as const;

/** Selects a tiny, varied shortlist from an existing ranked candidate set. */
export function selectDecisionPicks<T extends DecisionCandidate>(
  candidates: readonly T[],
  options: DecisionPickOptions = {},
): T[] {
  const limit = Math.max(1, Math.min(3, options.limit ?? 3));
  const excluded = options.excludedIds ?? new Set<string>();
  const affordable = candidates.filter((candidate) =>
    candidate.available &&
    !excluded.has(candidate.id) &&
    (options.budget == null || candidate.price <= options.budget),
  );
  const matchesIntent = (candidate: T) => options.intent
    ? candidate.features.includes(options.intent)
    : !options.surprise || !options.exploratoryIds?.has(candidate.id);
  const relevant = affordable.filter(matchesIntent);
  const exploratory = options.surprise
    ? affordable.filter((candidate) => options.exploratoryIds?.has(candidate.id) && (!options.intent || !candidate.features.includes(options.intent)))
    : [];

  // Surprise me keeps two of three picks aligned to the ranked/taste feed and
  // gives the last place to an eligible item from its exploration section.
  const preferred = options.surprise
    ? [...relevant, ...exploratory, ...affordable.filter((candidate) => !relevant.includes(candidate) && !exploratory.includes(candidate))]
    : [...relevant, ...affordable.filter((candidate) => !relevant.includes(candidate))];
  const selected: T[] = [];
  const restaurantCounts = new Map<string, number>();
  const push = (candidate: T) => {
    if (selected.length >= limit || selected.some((item) => item.id === candidate.id)) return;
    const count = restaurantCounts.get(candidate.restaurantId) ?? 0;
    if (count >= 2) return;
    selected.push(candidate);
    restaurantCounts.set(candidate.restaurantId, count + 1);
  };

  if (options.surprise && limit >= 3 && exploratory.length) {
    for (const candidate of relevant) {
      if (selected.length >= 2) break;
      push(candidate);
    }
    const surprisePick = exploratory.find((candidate) => !selected.some((item) => item.id === candidate.id));
    if (surprisePick && selected.length >= 2) push(surprisePick);
  }

  // Prefer one item per restaurant before allowing a second from the same one.
  for (const candidate of preferred) {
    if (selected.length >= limit) break;
    if ((restaurantCounts.get(candidate.restaurantId) ?? 0) === 0) push(candidate);
  }
  for (const candidate of preferred) {
    if (selected.length >= limit) break;
    push(candidate);
  }
  return selected;
}
